"use client";

import { useEffect, useMemo, useState } from "react";
import { useTx } from "@/components/LangContext";

// The schedule's practices, events, tournaments and games a post belongs to, picked on the post screen.
// FilmRoom runs inside the schedule app (under /film), so the schedule's data and its /api/film-link are
// on the same origin (called by full URL, past the /film prefix the layout adds to "/api/…"). Outside the
// schedule app there is no schedule, and the picker is not shown.
type SGame = { date?: string; opp?: string; phase?: string; film?: string };
type SEvent = { id?: string; kind?: string; team?: string; title?: string; start?: string; end?: string; film?: string; matches?: SGame[] };
export type SchedItem = { key: string; date: string; kind: string; team: string; title: string; sub?: string; other: boolean; mine: boolean };

const postIdOf = (url?: string) => url?.match(/\/posts\/([A-Za-z0-9_-]+)/)?.[1];
const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const TEAM_COLOR: Record<string, string> = { men: "#ff5100", women: "#5979ff", five: "#00a05a", both: "#c9c4bc" };
const KIND: Record<string, [string, string]> = {
  practice: ["練習", "Practice"],
  event: ["イベント", "Event"],
  tournament: ["大会", "Tournament"],
  league: ["リーグ", "League"],
  game: ["試合", "Game"],
};
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The schedule's items around now (half a year back, a month ahead), and which of them hold this post. */
export function useSchedule(postId?: string) {
  const [items, setItems] = useState<SchedItem[] | null>(null);
  const [staff, setStaff] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch(`${window.location.origin}/api/data`, { credentials: "same-origin" });
        if (!res.ok) throw 0;
        const data = (await res.json()) as { events?: SEvent[]; me?: { staff?: boolean } };
        const now = new Date();
        const from = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 180));
        const to = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 31));
        const out: SchedItem[] = [];
        const add = (key: string, date: string, kind: string, e: SEvent, title: string, film?: string, sub?: string) => {
          const p = postIdOf(film);
          out.push({ key, date, kind, team: e.team || "both", title, sub, mine: !!postId && p === postId, other: !!p && p !== postId });
        };
        for (const e of data.events ?? []) {
          if (!e.id || !e.start || !KIND[e.kind ?? ""]) continue;
          const end = e.end || e.start;
          // an item that holds this post is always listed, however far back
          const holds = (f?: string) => !!postId && postIdOf(f) === postId;
          if ((end < from || e.start > to) && !holds(e.film) && !(e.matches ?? []).some((g) => holds(g.film))) continue;
          add(e.id, e.start, e.kind!, e, e.title || "", e.film);
          (e.matches ?? []).forEach((g, i) => {
            add(`${e.id}#${i}`, g.date || e.start!, "game", e, g.opp ? `vs ${g.opp}` : g.phase || `Game ${i + 1}`, g.film, e.title);
          });
        }
        // newest first; a tournament's games right under it, in their order
        out.sort((a, b) => {
          const ka = a.key.split("#")[0], kb = b.key.split("#")[0];
          if (ka === kb) return (a.key.includes("#") ? 1 : 0) - (b.key.includes("#") ? 1 : 0) || a.date.localeCompare(b.date) || a.key.localeCompare(b.key, undefined, { numeric: true });
          const da = out.find((x) => x.key === ka)?.date ?? a.date, db = out.find((x) => x.key === kb)?.date ?? b.date;
          return db.localeCompare(da) || ka.localeCompare(kb);
        });
        if (!live) return;
        setItems(out);
        setStaff(!!data.me?.staff);
        setPicked(new Set(out.filter((x) => x.mine).map((x) => x.key)));
      } catch {
        if (live) setItems(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [postId]);
  const changed = useMemo(() => !!items && items.some((x) => x.mine !== picked.has(x.key)), [items, picked]);
  /** Saves the picks for the post (after it is created / saved). Returns an error message, or "". */
  async function save(id: string): Promise<string> {
    if (!items || (!changed && id === postId)) return "";
    try {
      const res = await fetch(`${window.location.origin}/api/film-link`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ post: id, items: [...picked] }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      return res.ok && d.ok ? "" : d.error || `${res.status}`;
    } catch {
      return "通信エラー";
    }
  }
  /** Takes this post off every schedule item (before the post is deleted). */
  async function unlinkAll() {
    if (!postId || !items?.some((x) => x.mine)) return;
    await fetch(`${window.location.origin}/api/film-link`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post: postId, items: [] }),
    }).catch(() => {});
  }
  return { items, staff, picked, setPicked, save, unlinkAll };
}

export default function SchedulePicker({ s }: { s: ReturnType<typeof useSchedule> }) {
  const tx = useTx();
  const [open, setOpen] = useState(false);
  const { items, staff, picked, setPicked } = s;
  if (!items) return null;
  const chosen = items.filter((x) => picked.has(x.key));
  const toggle = (k: string) => {
    const n = new Set(picked);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setPicked(n);
  };
  const label = (x: SchedItem) => {
    const [, m, d] = x.date.split("-").map(Number);
    const [y0, m0, d0] = x.date.split("-").map(Number);
    return { md: `${m}.${String(d).padStart(2, "0")}`, wd: WD[new Date(y0, m0 - 1, d0).getDay()] };
  };
  // a plain function, not a component: a component made inside here would be new on every render
  const row = (x: SchedItem) => {
    const on = picked.has(x.key), lock = x.other && !staff && !on, { md, wd } = label(x), game = x.kind === "game";
    return (
      <button
        key={x.key}
        type="button"
        disabled={lock}
        onClick={() => toggle(x.key)}
        aria-pressed={on}
        className={`w-full flex items-center gap-3 text-left rounded-lg px-3 py-2 transition ${game ? "pl-8" : ""} ${
          on ? "bg-neutral-700" : "bg-neutral-800/60 hover:bg-neutral-800"
        } ${lock ? "opacity-40" : ""}`}
      >
        <span
          className={`shrink-0 w-5 h-5 rounded-md flex items-center justify-center text-[13px] font-bold ${on ? "bg-cta text-cta-ink" : "bg-neutral-900"}`}
          aria-hidden="true"
        >
          {on ? "✓" : ""}
        </span>
        <span className="fr-num shrink-0 w-[68px] text-neutral-200 text-[15px] leading-none">
          {md} <small className="text-[11px] text-neutral-500">{wd}</small>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold leading-tight" style={{ color: TEAM_COLOR[x.team] ?? TEAM_COLOR.both }}>
            {tx(...KIND[x.kind])}
            {x.sub ? <span className="text-neutral-500 font-normal"> · {x.sub}</span> : null}
          </span>
          <span className="block truncate text-sm text-neutral-100">{x.title}</span>
        </span>
        {x.other && !on ? (
          <span className="shrink-0 text-[11px] text-neutral-500">{tx("別の投稿あり", "Other post")}</span>
        ) : null}
      </button>
    );
  };
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-400 mb-1">{tx("予定（練習・大会・試合）", "Schedule (practice, tournament, game)")}</label>
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {chosen.map((x) => {
            const { md } = label(x);
            return (
              <span key={x.key} className="flex items-center gap-1.5 pl-3 pr-1 py-1 bg-neutral-800 rounded-full text-xs text-neutral-200">
                <i className="w-1.5 h-1.5 rounded-full" style={{ background: TEAM_COLOR[x.team] ?? TEAM_COLOR.both }} aria-hidden="true" />
                <span className="fr-num">{md}</span> {tx(...KIND[x.kind])} {x.title}
                <button
                  type="button"
                  onClick={() => toggle(x.key)}
                  aria-label={tx("外す", "Remove")}
                  className="w-6 h-6 flex items-center justify-center rounded-full text-neutral-500 hover:text-neutral-200 hover:bg-neutral-700"
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="px-4 h-9 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-sm text-neutral-200 transition"
      >
        {open ? tx("閉じる", "Close") : chosen.length ? tx("予定を変える", "Change") : tx("予定を選ぶ", "Pick from schedule")}
      </button>
      {open && (
        <div className="mt-2 max-h-[360px] overflow-y-auto space-y-1 rounded-xl bg-neutral-900 p-2">
          {items.length ? items.map(row) : <p className="text-sm text-neutral-500 p-2">{tx("この期間の予定はありません", "Nothing on the schedule")}</p>}
        </div>
      )}
    </div>
  );
}
