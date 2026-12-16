import { NextResponse, type NextRequest } from "next/server";
import { encode, decode } from "next-auth/jwt";
import { PROXY_SECRET, SCHEDULE_ORIGIN, ensureUser, sunriseOn } from "@/lib/sunrise";

// The gate for FilmRoom inside the schedule app (see src/lib/sunrise.ts). Every request has to come
// through the schedule app, which vouches for who is signed in; this signs them in to FilmRoom too
// (a normal NextAuth session cookie), so the rest of the app works exactly as it did with its own login.

const AUTH_SECRET = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "";
const MAX_AGE = 30 * 24 * 60 * 60;
// Raised when what ensureUser sets up changes (v2: every member in both teams), so sessions signed in before
// go through it once more instead of keeping the old memberships until their cookie runs out.
const SETUP_V = 2;

export async function proxy(req: NextRequest) {
  if (!sunriseOn()) return NextResponse.next(); // not switched on: FilmRoom as before
  const path = req.nextUrl.pathname;

  // a big upload sent straight here with its ticket (checked in the route), and its CORS preflight
  if (path === "/api/upload" && (req.method === "OPTIONS" || req.nextUrl.searchParams.has("ticket"))) return NextResponse.next();

  // opened directly (the old Railway address, a bookmark): go through the schedule app instead
  if (req.headers.get("x-film-secret") !== PROXY_SECRET) {
    return NextResponse.redirect(new URL(`/film${path === "/" ? "/" : path}${req.nextUrl.search}`, SCHEDULE_ORIGIN));
  }

  // no login, sign-up or invite screens any more
  if (path === "/login" || path === "/register" || path === "/teams/new" || path.startsWith("/api/auth/register") || path.startsWith("/api/teams/join")) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const member = req.headers.get("x-sunrise-member") || "";
  if (!member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const staff = req.headers.get("x-sunrise-staff") === "1";

  // NextAuth's own cookie name (secure on https)
  const base = process.env.NEXTAUTH_URL || process.env.AUTH_URL || "";
  const secure = base ? base.startsWith("https:") : (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol).startsWith("https");
  const name = `${secure ? "__Secure-" : ""}authjs.session-token`;

  // already signed in as this member
  const cur = req.cookies.get(name)?.value;
  if (cur) {
    try {
      const t = await decode({ token: cur, secret: AUTH_SECRET, salt: name });
      if (t && t.member === member && t.id && t.v === SETUP_V) return NextResponse.next();
    } catch {}
  }

  const user = await ensureUser(member, staff);
  if (!user) return NextResponse.json({ error: "Unknown member" }, { status: 403 });
  const token = await encode({
    token: { sub: user.id, id: user.id, name: user.name, email: user.email, member, v: SETUP_V },
    secret: AUTH_SECRET,
    salt: name,
    maxAge: MAX_AGE,
  });

  // this very request is signed in too, and the browser keeps the cookie for the next ones
  const headers = new Headers(req.headers);
  const rest = (headers.get("cookie") || "").split(/;\s*/).filter((c) => c && !c.startsWith(name + "="));
  headers.set("cookie", [...rest, `${name}=${token}`].join("; "));
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(name, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: MAX_AGE });
  return res;
}

export const config = {
  // "/" on its own too: the pattern below needs something after /film/
  matcher: ["/", "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|logo.svg).*)"],
};
