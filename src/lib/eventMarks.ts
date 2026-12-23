const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

// The schedule's practices, tournaments and games that link to a FilmRoom post. FilmRoom runs inside the
// schedule app (under /film), so its event list is on the same origin; outside it there is none.
export type EventMark = { kind: string; md: string; wd: string; sub?: string; color: string; date: string };
const TEAM_COLOR: Record<string, string> = { men: "#ff5100", women: "#5979ff", both: "#c9c4bc" };
type SchedGame = { date?: string; opp?: string; film?: string };
type SchedEvent = { kind?: string; team?: string; title?: string; start?: string; film?: string; matches?: SchedGame[] };
const postIdOf = (url?: string) => url?.match(/\/posts\/([A-Za-z0-9_-]+)/)?.[1];
function markFor(kind: string, date: string, team: string | undefined, sub?: string): EventMark {
  const [y, m, dd] = date.split("-").map(Number);
  const wd = WD[new Date(y, (m || 1) - 1, dd || 1).getDay()];
  return { kind, md: `${m}.${String(dd).padStart(2, "0")}`, wd, sub, color: TEAM_COLOR[team ?? ""] ?? TEAM_COLOR.men, date };
}
export async function loadEventMarks(): Promise<Map<string, EventMark>> {
  const out = new Map<string, EventMark>();
  try {
    const res = await fetch(`${window.location.origin}/api/data`, { credentials: "same-origin" });
    if (!res.ok) return out;
    const data = (await res.json()) as { events?: SchedEvent[] };
    for (const e of data.events ?? []) {
      if (!e.start) continue;
      const add = (url: string | undefined, mark: EventMark) => {
        const id = postIdOf(url);
        // the earliest event wins when one post is linked from several
        if (id && (!out.has(id) || out.get(id)!.date > mark.date)) out.set(id, mark);
      };
      const kind = e.kind === "tournament" ? "Tournament" : e.kind === "practice" ? "Practice" : e.kind ?? "Event";
      add(e.film, markFor(kind, e.start, e.team, e.kind === "tournament" ? e.title : undefined));
      for (const g of e.matches ?? []) {
        if (g.film) add(g.film, markFor("Game", g.date || e.start, e.team, g.opp ? `vs ${g.opp}` : e.title));
      }
    }
  } catch {
    // not inside the schedule app, or it could not answer: no marks
  }
  return out;
}
