import { auth } from "@/lib/auth";
import { sunriseOn, uploadTicket } from "@/lib/sunrise";

// Where to send an upload. Inside the schedule app: straight to this server's own address with a
// short-lived ticket (the schedule app's host caps request bodies far below a video). Otherwise the
// normal same-origin route.
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Login required" }, { status: 401 });
  const direct = (process.env.FILM_DIRECT_ORIGIN || "").replace(/\/$/, "");
  if (!sunriseOn() || !direct) return Response.json({ url: "/api/upload" });
  return Response.json({ url: `${direct}/film/api/upload?ticket=${encodeURIComponent(uploadTicket(session.user.id))}` });
}
