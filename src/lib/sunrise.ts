import crypto from "crypto";
import bcryptjs from "bcryptjs";
import { prisma } from "./prisma";

// FilmRoom inside the Uenohara Sunrise schedule app.
//
// The schedule app serves FilmRoom at its own /film path and passes every request on to this server,
// adding who is signed in there (x-sunrise-member / x-sunrise-staff) and a secret only the two servers
// know (x-film-secret = FILM_PROXY_SECRET). So FilmRoom has no login of its own any more: a member of the
// schedule app is a FilmRoom user, made (or matched) the first time they open it, and put in the team
// their category says. Without FILM_PROXY_SECRET set, none of this is on and FilmRoom works as before.

export const PROXY_SECRET = process.env.FILM_PROXY_SECRET || "";
export const SCHEDULE_ORIGIN = (process.env.SCHEDULE_ORIGIN || "").replace(/\/$/, "");
export const sunriseOn = () => Boolean(PROXY_SECRET && SCHEDULE_ORIGIN);

export const memberEmail = (member: string) => `sunrise-${member}@film.local`;

type Info = { id: string; name: string; team: "men" | "women" | "five" | "both"; t5: boolean; staff: boolean };

async function memberInfo(member: string): Promise<Info | null> {
  const r = await fetch(`${SCHEDULE_ORIGIN}/api/film-member?id=${encodeURIComponent(member)}`, {
    headers: { "x-film-secret": PROXY_SECRET },
    cache: "no-store",
  });
  if (!r.ok) return null;
  const d = await r.json();
  return d && d.ok ? (d as Info) : null;
}

const norm = (s: string) => s.replace(/[\s　]/g, "").toLowerCase();

/** The FilmRoom teams a member belongs in: staff in all of them, a player in their category's. */
async function teamsFor(info: Info, staff: boolean) {
  const teams = await prisma.team.findMany({ select: { id: true, name: true } });
  if (staff) return teams.map((t) => t.id);
  const women = (n: string) => /女|women|ウィメンズ|レディース|ladies/i.test(n);
  const byEnv = { men: process.env.FILM_TEAM_MEN, women: process.env.FILM_TEAM_WOMEN };
  const men = byEnv.men || teams.find((t) => !women(t.name))?.id;
  const wom = byEnv.women || teams.find((t) => women(t.name))?.id;
  // 5on5-only players watch with the men's team; "both" (men and women) get both
  const want = info.team === "women" ? [wom] : info.team === "both" ? [men, wom] : [men];
  return want.filter((x): x is string => !!x);
}

/**
 * The FilmRoom user for a schedule-app member: found by its member address, else an existing FilmRoom
 * account with the same name (so people who used FilmRoom before keep their posts), else a new one.
 * Their team memberships are brought in line each time (added, never taken away).
 */
export async function ensureUser(member: string, staff: boolean) {
  const email = memberEmail(member);
  let user = await prisma.user.findUnique({ where: { email } });
  const info = await memberInfo(member);
  if (!user) {
    if (!info) return null;
    const same = (await prisma.user.findMany({ where: { NOT: { email: { endsWith: "@film.local" } } } })).filter(
      (u) => norm(u.name) === norm(info.name)
    );
    if (same.length === 1) {
      user = await prisma.user.update({ where: { id: same[0].id }, data: { email } });
    } else {
      // no password anyone could use: sign-in only ever comes from the schedule app
      const password = await bcryptjs.hash(crypto.randomBytes(24).toString("hex"), 10);
      user = await prisma.user.create({ data: { name: info.name, email, password } });
    }
  }
  if (info) {
    for (const teamId of await teamsFor(info, staff)) {
      await prisma.teamMembership.upsert({
        where: { userId_teamId: { userId: user.id, teamId } },
        update: staff ? { role: "admin" } : {},
        create: { userId: user.id, teamId, role: staff ? "admin" : "member" },
      });
    }
  }
  return user;
}

// Big videos go straight from the phone to this server (not through the schedule app, whose host caps
// request bodies), with a short-lived ticket the signed-in page asks for first.
const sign = (s: string) => crypto.createHmac("sha256", PROXY_SECRET).update(s).digest("hex");

export function uploadTicket(userId: string) {
  const body = `${userId}.${Date.now() + 2 * 60 * 60 * 1000}`;
  return `${body}.${sign(body)}`;
}

export function ticketUser(ticket: string | null): string | null {
  if (!ticket || !PROXY_SECRET) return null;
  const i = ticket.lastIndexOf(".");
  const body = ticket.slice(0, i), sig = ticket.slice(i + 1);
  const good = sign(body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const [userId, exp] = body.split(".");
  return Number(exp) > Date.now() ? userId : null;
}
