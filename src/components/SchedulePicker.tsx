"use client";

import { useEffect, useMemo, useState } from "react";
import { useTx } from "@/components/LangContext";
import { CrossIcon } from "@/components/PostFields";

// The schedule's practices, events, tournaments and games a post belongs to, picked on the post screen.
// FilmRoom runs inside the schedule app (under /film), so the schedule's data and its /api/film-link are
// on the same origin (called by full URL, past the /film prefix the layout adds to "/api/…"). Outside the
// schedule app there is no schedule, and the picker is not shown.
type SGame = { date?: string; opp?: string; phase?: string; film?: string };
type SEvent = { id?: string; kind?: string; team?: string; title?: string; start?: string; end?: string; film?: string; matches?: SGame[] };
export type SchedItem = { key: string; date: string; end: string; kind: string; team: string; title: string; sub?: string; other: boolean; mine: boolean };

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
        const add = (key: string, date: string, end: string, kind: string, e: SEvent, title: string, film?: string, sub?: string) => {
          const p = postIdOf(film);
          out.push({ key, date, end, kind, team: e.team || "both", title, sub, mine: !!postId && p === postId, other: !!p && p !== postId });
        };
        for (const e of data.events ?? []) {
          if (!e.id || !e.start || !KIND[e.kind ?? ""]) continue;
          const end = e.end || e.start;
          // an item that holds this post is always listed, however far back
          const holds = (f?: string) => !!postId && postIdOf(f) === postId;
          if ((end < from || e.start > to) && !holds(e.film) && !(e.matches ?? []).some((g) => holds(g.film))) continue;
          add(e.id, e.start, end, e.kind!, e, e.title || "", e.film);
          (e.matches ?? []).forEach((g, i) => {
            add(`${e.id}#${i}`, g.date || e.start!, g.date || e.start!, "game", e, g.opp ? `vs ${g.opp}` : g.phase || `Game ${i + 1}`, g.film, e.title);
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
  const [q, setQ] = useState("");
  const [on, setOn] = useState("");
  const { items, staff, picked, setPicked } = s;
  if (!items) return null;
  const chosen = items.filter((x) => picked.has(x.key));
  // narrowing: a day (an item that runs over it, a tournament's period included) and words, every one of
  // them found in the title, the tournament's name, the kind (練習 / Practice …) or the date (12.23, 2026-12-23)
  const words = q.trim().toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
  const shown = items.filter((x) => {
    if (on && (x.date > on || x.end < on)) return false;
    if (!words.length) return true;
    const [, m, d] = x.date.split("-").map(Number);
    const hay = [x.title, x.sub ?? "", ...KIND[x.kind], x.date, `${m}.${String(d).padStart(2, "0")}`, `${m}/${d}`].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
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
        className={`fr-srow${game ? " is-game" : ""}${on ? " is-on" : ""}`}
      >
        <span
          className="fr-sbox"
          aria-hidden="true"
        >
          {on && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" className="block">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
        <span className="fr-sday">
          {md} <small>{wd}</small>
        </span>
        <span className="min-w-0 flex-1">
          <span className="fr-skind" style={{ color: TEAM_COLOR[x.team] ?? TEAM_COLOR.both }}>
            {tx(...KIND[x.kind])}
            {x.sub ? <span> / {x.sub}</span> : null}
          </span>
          <span className="fr-stitle">{x.title}</span>
        </span>
        {x.other && !on ? (
          <span className="fr-sother">{tx("別の投稿あり", "Other post")}</span>
        ) : null}
      </button>
    );
  };
  return (
    <div className="fr-f">
      <span className="fr-lab">{tx("予定（練習・大会・試合）", "Schedule (practice, tournament, game)")}</span>
      {chosen.length > 0 && (
        <div className="fr-picks is-first">
          {chosen.map((x) => {
            const { md } = label(x);
            return (
              <span key={x.key} className="fr-pick">
                <i style={{ background: TEAM_COLOR[x.team] ?? TEAM_COLOR.both }} aria-hidden="true" />
                <span className="fr-pick-t"><b>{md}</b> {tx(...KIND[x.kind])} {x.title}</span>
                <button
                  type="button"
                  onClick={() => toggle(x.key)}
                  aria-label={tx("外す", "Remove")}
                >
                  <CrossIcon />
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
        className="fr-btn"
      >
        {open ? tx("閉じる", "Close") : chosen.length ? tx("予定を変える", "Change") : tx("予定を選ぶ", "Pick from schedule")}
      </button>
      {open && (
        <div className="fr-spanel">
          <div className="flex flex-wrap gap-2 mb-2">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx("名称・相手・日付で探す", "Search title, opponent, date")}
              aria-label={tx("フリーワード", "Search")}
              className="fr-in is-lift is-find"
            />
            <input
              type="date"
              value={on}
              onChange={(e) => setOn(e.target.value)}
              aria-label={tx("日付", "Date")}
              className="fr-in is-lift is-date"
            />
          </div>
          {(q || on) && (
            <div className="fr-sfound">
              <span>{tx(`${shown.length}件`, `${shown.length} found`)}</span>
              <button type="button" onClick={() => { setQ(""); setOn(""); }} className="fr-btn is-lift is-sm">
                {tx("条件を消す", "Clear")}
              </button>
            </div>
          )}
          <div className="max-h-[360px] overflow-y-auto overscroll-contain space-y-1 rounded-lg">
            {shown.length ? shown.map(row) : <p className="fr-snone">{items.length ? tx("条件に合う予定はありません", "Nothing matches") : tx("この期間の予定はありません", "Nothing on the schedule")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
