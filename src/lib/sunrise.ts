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

type Info = { id: string; name: string; nameJa?: string; nameEn?: string; team: "men" | "women" | "five" | "both"; t5: boolean; staff: boolean };

async function memberInfo(member: string): Promise<Info | null> {
  const r = await fetch(`${SCHEDULE_ORIGIN}/api/film-member?id=${encodeURIComponent(member)}`, {
    headers: { "x-film-secret": PROXY_SECRET },
    cache: "no-store",
  });
  if (!r.ok) return null;
  const d = await r.json();
  return d && d.ok ? (d as Info) : null;
}

// A name written as 斉藤諒馬, 斉藤 諒馬, Ryoma Saito, SAITO Ryoma or saito.ryoma is the same person: compare
// without spaces, dots, hyphens or case, and an English name in either order (given/family).
const SEP = /[\s　.\-_・,'’]+/g;
const norm = (s: string) => s.normalize("NFKC").replace(SEP, "").toLowerCase();
function namesOf(info: Info) {
  const out = new Set<string>();
  for (const n of [info.name, info.nameJa, info.nameEn]) {
    if (!n) continue;
    out.add(norm(n));
    const w = n.normalize("NFKC").trim().split(SEP).filter(Boolean);
    if (w.length >= 2) out.add(norm([...w].reverse().join("")));
  }
  out.delete("");
  return out;
}

/**
 * The FilmRoom teams a member belongs in: the men's and the women's team, found by name (men's / 男子,
 * women's / 女子) or set with FILM_TEAM_MEN / FILM_TEAM_WOMEN. Staff join both; a player their category's.
 * Any other team (tests, old ones) is never joined automatically.
 */
async function teamsFor(info: Info, staff: boolean) {
  const teams = await prisma.team.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  const isWomen = (n: string) => /女|women|ladies/i.test(n);
  const isMen = (n: string) => !isWomen(n) && /男|(^|[^a-z])men/i.test(n);
  const men = process.env.FILM_TEAM_MEN || teams.find((t) => isMen(t.name))?.id;
  const wom = process.env.FILM_TEAM_WOMEN || teams.find((t) => isWomen(t.name))?.id;
  // 5on5-only players watch with the men's team; "both" (men and women) get both
  const want = staff || info.team === "both" ? [men, wom] : info.team === "women" ? [wom] : [men];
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
    // an earlier FilmRoom account of theirs: its name, or the part of its email before @, matches one of
    // their names (Japanese or English, see namesOf). Only when exactly one account matches; else a new one.
    const names = namesOf(info);
    const same = (await prisma.user.findMany({ where: { NOT: { email: { endsWith: "@film.local" } } } })).filter(
      (u) => names.has(norm(u.name)) || names.has(norm(u.email.split("@")[0]))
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
