"use client";

import { useTx } from "@/components/LangContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Block } from "@/lib/types";
import { YouTubePlayer, UploadedVideo } from "@/components/VideoPlayer";
import MediaCarousel from "@/components/MediaCarousel";
import GroupBadge from "@/components/GroupBadge";
import TagList from "@/components/TagList";
import FilterSheet from "@/components/FilterSheet";
import { useBoardFilter } from "@/components/BoardFilterContext";
import { groupBandStyle } from "@/lib/chipStyles";
import { groupBlocks, hasGroups } from "@/lib/blocks";
import { hexAlpha, inkOn, teamAccent } from "@/lib/color";

interface Tag {
  name: string;
  count: number;
  color: string | null;
  tagGroupId: string | null;
  tagGroupName: string | null;
}

interface Group {
  id: string;
  name: string;
  color: string | null;
  count: number;
}

interface Post {
  id: string;
  title: string;
  blocks: Block[];
  createdAt: string;
  author: { name: string };
  tags: { id: string; name: string; color?: string | null }[];
  groupId: string | null;
  group: { id: string; name: string; color: string | null } | null;
  _count: { messages: number };
}

// Uploaded videos, and linked ones (YouTube and the like). Images are rare enough not to be counted.
function getMediaCounts(blocks: Block[]) {
  let videos = 0;
  let links = 0;
  for (const b of blocks) {
    if (b.type === "video") videos++;
    if (b.type === "youtube") links++;
    if (b.type === "carousel") videos += b.items.filter((it) => it.type === "video").length;
  }
  return { videos, links };
}

function isMedia(block: Block): boolean {
  return (
    block.type === "video" ||
    block.type === "image" ||
    block.type === "youtube" ||
    block.type === "carousel"
  );
}

const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

// The counts' icons, each drawn to the same width and centred in its box: a camera (uploaded video),
// a chain link (YouTube and other links), a speech bubble (comments).
const VideoGlyph = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="block">
    <rect x="2" y="5.5" width="13.5" height="13" rx="2.6" />
    <path d="M17 10.6l3.7-2.9a.8.8 0 0 1 1.3.64v7.32a.8.8 0 0 1-1.3.64L17 13.4z" />
  </svg>
);
const LinkGlyph = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="block">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);
const CommentGlyph = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="block">
    <path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H10l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
  </svg>
);

// The schedule's practices, tournaments and games that link to a FilmRoom post. FilmRoom runs inside the
// schedule app (under /film), so its event list is on the same origin; outside it there is none.
type EventMark = { kind: string; md: string; wd: string; sub?: string; color: string; date: string };
const TEAM_COLOR: Record<string, string> = { men: "#ff5100", women: "#5979ff", both: "#c9c4bc" };
type SchedGame = { date?: string; opp?: string; film?: string };
type SchedEvent = { kind?: string; team?: string; title?: string; start?: string; film?: string; matches?: SchedGame[] };
const postIdOf = (url?: string) => url?.match(/\/posts\/([A-Za-z0-9_-]+)/)?.[1];
function markFor(kind: string, date: string, team: string | undefined, sub?: string): EventMark {
  const [y, m, dd] = date.split("-").map(Number);
  const wd = WD[new Date(y, (m || 1) - 1, dd || 1).getDay()];
  return { kind, md: `${m}.${String(dd).padStart(2, "0")}`, wd, sub, color: TEAM_COLOR[team ?? ""] ?? TEAM_COLOR.men, date };
}
async function loadEventMarks(): Promise<Map<string, EventMark>> {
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

// A post row on the board, in the manner of the schedule app's list: the group as a coloured label with
// who posted it and when (2026.12.20) under it, the title and tags, the practice / tournament / game it
// belongs to (from the schedule, in that team's colour), and a darker panel with the counts of videos,
// images and comments. On a phone it all stacks beside the counts.
function PostCard({
  post,
  colorMap,
  accent,
  selecting = false,
  selected = false,
  onToggle,
  ev,
}: {
  post: Post;
  colorMap?: Map<string, string | null>;
  /** The team colour (men's orange, women's blue), as in the schedule app. */
  accent: string;
  /** Merge mode: the card toggles a selection instead of opening the post. */
  selecting?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  /** The schedule's event this post is linked from, if any. */
  ev?: EventMark;
}) {
  const tx = useTx();
  const { videos, links } = getMediaCounts(post.blocks);
  // Title and tags share a line when they fit. When they don't, the tags go to the second line together;
  // only a title that itself takes two lines has them run on after it (two lines in all).
  const titleRef = useRef<HTMLSpanElement>(null);
  const [longTitle, setLongTitle] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const measure = () => setLongTitle(el.getClientRects().length === 2);
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [post.title]);
  const d = new Date(post.createdAt);
  const posted = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  const label = post.group ? post.group.color ?? accent : "var(--fr-mute)";
  const kind = post.group?.name ?? "Post";
  const counts: [() => React.ReactElement, number, string][] = [
    [VideoGlyph, videos, tx("動画", "Videos")],
    [LinkGlyph, links, tx("リンク", "Links")],
    [CommentGlyph, post._count.messages, tx("コメント", "Comments")],
  ];
  return (
    <div className="fr-row" style={{ ["--ac" as string]: accent }}>
      <Link
        href={`/posts/${post.id}`}
        onClick={
          selecting
            ? (e) => {
                e.preventDefault();
                onToggle?.();
              }
            : undefined
        }
        aria-pressed={selecting ? selected : undefined}
        className={`fr-card ${selecting ? "has-check" : ""} ${selected ? "is-selected" : ""}`}
      >
        {selecting && (
          <span aria-hidden className={`fr-check ${selected ? "bg-[#ff5100] text-white" : "bg-white/10"}`}>
            {selected && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" className="block">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        )}
        {/* A band across the top in the group's colour: the group in full (names are long, in English). It stops
            at the counts, which run the card's whole height. */}
        <span
          className={`fr-band${post.group ? "" : " is-plain"}`}
          style={post.group ? { ["--gc" as string]: label, ["--gt" as string]: inkOn(label) } : undefined}
        >
          <span className="fr-gn">{kind}</span>
        </span>
        <span className="fr-main">
          <span className={`fr-tt${longTitle ? " is-long" : ""}`}>
          <span ref={titleRef} className="fr-title">{post.title}</span>
          {post.tags.length > 0 && (
            <span className="fr-tags">
              {post.tags.slice(0, 3).map((t) => {
                const c = t.color ?? colorMap?.get(t.name) ?? null;
                return (
                  <span key={t.id ?? t.name} className="fr-tag" style={c ? { color: c } : undefined}>
                    #{t.name}
                  </span>
                );
              })}
              {post.tags.length > 3 && <span className="fr-more">+{post.tags.length - 3}</span>}
            </span>
          )}
          </span>
        </span>
        {/* The bottom row in two areas: who posted it and when, then the practice, tournament or game it is
            linked from in the schedule, tinted with its team colour. No event: the first takes the row. */}
        <span className="fr-foot">
          <span className="fr-by">
            <span className="fr-nm">{post.author.name}</span>
            <span className="fr-sep" aria-hidden>/</span>
            <time className="fr-at">{posted}</time>
          </span>
          {ev && (
            <span className="fr-ev" style={{ ["--ec" as string]: ev.color }}>
              <b>{ev.kind}</b>
              <i>
                {ev.md} {ev.wd}
              </i>
              {ev.sub && <span>{ev.sub}</span>}
            </span>
          )}
        </span>
        <span className="fr-counts">
          {counts.map(([G, n, name]) => (
            <span key={name} aria-label={`${name} ${n}`}>
              <i><G /></i>
              <b>{n}</b>
            </span>
          ))}
        </span>
      </Link>
    </div>
  );
}

function MediaTagList({ tags, colorMap }: { tags?: string[]; colorMap: Map<string, string | null> }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div className="mt-2">
      <TagList tags={tags.map((t) => ({ name: t, color: colorMap.get(t) ?? null }))} max={3} />
    </div>
  );
}

function MediaBlock({ block }: { block: Block }) {
  if (block.type === "youtube") {
    return <YouTubePlayer url={block.url} startTime={block.startTime} endTime={block.endTime} />;
  }
  if (block.type === "carousel") {
    return <MediaCarousel items={block.items} />;
  }
  if (block.type === "video") {
    return <UploadedVideo url={block.url} />;
  }
  if (block.type === "image") {
    return (
      <div className="rounded-xl overflow-hidden">
        <img src={block.url} alt="" className="w-full" />
      </div>
    );
  }
  return null;
}

async function fetchBoard(): Promise<BoardData> {
  const teams: BoardData["teams"] = await (await fetch("/api/teams")).json();
  if (!teams.length) return { teams, teamId: null, posts: [], tags: [], groups: [] };
  const activeId = document.cookie.match(/activeTeamId=([^;]+)/)?.[1];
  const teamId = teams.find((t) => t.id === activeId)?.id ?? teams[0].id;
  const [posts, tags, groups] = await Promise.all(
    ["posts", "tags", "groups"].map((k) => fetch(`/api/${k}?teamId=${teamId}`).then((r) => r.json()))
  );
  return { teams, teamId, posts, tags, groups };
}

/** The board's data, put in the page itself by the server (timeline/page.tsx). */
export type BoardData = { teams: { id: string; name: string; role?: string }[]; teamId: string | null; posts: Post[]; tags: Tag[]; groups: Group[] };

export default function Board({ initial }: { initial: BoardData | null }) {
  const tx = useTx();
  const { status } = useSession();
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeTeamName, setActiveTeamName] = useState<string | null>(null);
  const [teamCount, setTeamCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [noTeam, setNoTeam] = useState(false);
  // Thread merging (staff): 編集 turns the cards into a selection; 統合 asks which thread to keep.
  const [isAdmin, setIsAdmin] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [keepId, setKeepId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [eventMarks, setEventMarks] = useState<Map<string, EventMark>>(new Map());
  useEffect(() => {
    if (status !== "authenticated") return;
    loadEventMarks().then(setEventMarks);
  }, [status]);

  // The filter controls themselves live in the header's menu, so what they set
  // is shared state rather than this page's.
  const {
    titleQuery,
    setTitleQuery,
    activeGroupId,
    setActiveGroupId,
    activeTags,
    setActiveTags,
    toggleTag,
    matchMode,
    clearFilters,
  } = useBoardFilter();

  useEffect(() => {
    if (status !== "authenticated") return;

    async function load() {
      // What came with the page is used as it is; after a merge, or if the server could not add it, it is asked for here.
      const data = reloadKey === 0 && initial ? initial : await fetchBoard();
      if (!data.teams.length) {
        setNoTeam(true);
        setLoading(false);
        return;
      }
      const activeTeam = data.teams.find((t) => t.id === data.teamId) ?? data.teams[0];
      setActiveTeamName(activeTeam.name ?? null);
      setIsAdmin(activeTeam.role === "admin");
      setTeamCount(data.teams.length);
      setPosts(data.posts);
      setTags(data.tags);
      setGroups(data.groups);

      // Pre-apply filters passed via the URL, so a filtered board survives a
      // reload and can be shared as a link. ?group= is how the picker hands
      // over; ?tag= is comma-separated.
      const params = new URLSearchParams(window.location.search);
      const urlTag = params.get("tag");
      if (urlTag) {
        setActiveTags(urlTag.split(",").map((s) => s.trim()).filter(Boolean));
      }
      const urlGroup = params.get("group");
      if (urlGroup) setActiveGroupId(urlGroup);

      setLoading(false);
    }
    load();
  }, [status, setActiveTags, setActiveGroupId, reloadKey, initial]);

  if (status === "loading" || (status === "authenticated" && loading)) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center text-neutral-500">
        Loading...
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-neutral-100 mb-3">Welcome to FilmRoom</h1>
        <p className="text-neutral-500 text-sm mb-6">
          Log in to view your team&apos;s video board.
        </p>
        <Link
          href="/login"
          className="inline-block bg-cta hover:bg-cta-hover text-cta-ink px-6 py-2.5 rounded-lg text-sm transition"
        >
          Log In
        </Link>
      </div>
    );
  }

  if (noTeam) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-neutral-100 mb-3">Join a Team</h1>
        <p className="text-neutral-500 text-sm mb-6">
          You need to create or join a team before you can see the board.
        </p>
        <Link
          href="/teams/new"
          className="inline-block bg-cta hover:bg-cta-hover text-cta-ink px-6 py-2.5 rounded-lg text-sm transition"
        >
          Create or Join Team
        </Link>
      </div>
    );
  }

  const searchTerm = titleQuery.trim().toLowerCase();
  const colorMap = new Map<string, string | null>(tags.map((t) => [t.name, t.color]));

  // Group filter applies first, forming the base set for both views.
  const basePosts = activeGroupId ? posts.filter((p) => p.groupId === activeGroupId) : posts;

  const tagLabel = activeTags.map((t) => `#${t}`).join(matchMode === "and" ? " + " : " or ");

  // Filtering by tag or searching by title shows results in two separate
  // sections: the individual clips (threads) that match, then the posts that
  // match as a whole. Threads come first.
  const filtering = activeTags.length > 0 || !!searchTerm;

  const matchesTags = (names: string[]) =>
    matchMode === "and"
      ? activeTags.every((tag) => names.includes(tag))
      : activeTags.some((tag) => names.includes(tag));

  // Threads: media blocks matched by their OWN tags (a post-level tag surfaces
  // the post in the section below instead of flooding this list with its clips).
  const blockMatches = (block: Block, post: Post) => {
    if (!isMedia(block)) return false;
    const blockTags = "tags" in block ? block.tags ?? [] : [];
    if (activeTags.length > 0 && !matchesTags(blockTags)) return false;
    if (searchTerm) {
      const caption = "caption" in block ? block.caption ?? "" : "";
      const haystack = `${caption} ${post.title}`.toLowerCase();
      if (!haystack.includes(searchTerm)) return false;
    }
    return true;
  };

  // A hit is shown with the set it belongs to, so a clip arrives together with
  // the text that explains it. Posts that don't use grouping keep the old
  // behaviour of listing the matching clip on its own.
  const mediaItems = filtering
    ? basePosts.flatMap((post) => {
        if (!hasGroups(post.blocks)) {
          return post.blocks
            .map((block, index) => ({ block, index }))
            .filter(({ block }) => blockMatches(block, post))
            .map(({ block, index }) => ({
              key: `${post.id}-${index}`,
              post,
              title: undefined as string | undefined,
              items: [{ block, index }],
            }));
        }
        return groupBlocks(post.blocks)
          .filter((group) => group.items.some(({ block }) => blockMatches(block, post)))
          .map((group) => ({
            key: `${post.id}-g${group.startIndex}`,
            post,
            title: group.title,
            items: group.items,
          }));
      })
    : [];

  // Posts: matched by their own (post-level) tags and/or title.
  const matchedPosts = basePosts.filter((post) => {
    if (activeTags.length > 0 && !matchesTags(post.tags.map((t) => t.name))) return false;
    if (searchTerm && !post.title.toLowerCase().includes(searchTerm)) return false;
    return true;
  });

  // Unfiltered board.
  const filteredPosts = matchedPosts;

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;

  // A group on its own doesn't change the layout (still a plain list of posts),
  // but it does have to be visible — with the group tabs now in the menu, the
  // chip row is the only thing saying why the board is shorter than usual.
  const anyFilter = filtering || activeGroup !== null;
  // On the filter button: how many groups and tags are picked (the title search has its own box).
  const filterCount = activeTags.length + (activeGroup ? 1 : 0);
  // The schedule app's team colours: women's blue, otherwise (men's) orange.
  const accent = teamAccent(activeTeamName);

  // Merge mode helpers. Selected posts keep the order they were picked in; the first picked is the default to keep.
  const selectedPosts = selected
    .map((id) => posts.find((p) => p.id === id))
    .filter((p): p is Post => !!p);
  function toggleSelected(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }
  function stopSelecting() {
    setSelecting(false);
    setSelected([]);
  }
  function openMerge() {
    setKeepId(selected[0] ?? null);
    setMergeError(null);
    setMergeOpen(true);
  }
  async function doMerge() {
    if (!keepId) return;
    setMerging(true);
    setMergeError(null);
    const res = await fetch("/api/posts/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetId: keepId, sourceIds: selected.filter((id) => id !== keepId) }),
    });
    setMerging(false);
    if (!res.ok) {
      setMergeError((await res.json().catch(() => null))?.error ?? tx("統合できませんでした", "Couldn’t merge"));
      return;
    }
    setMergeOpen(false);
    stopSelecting();
    setReloadKey((k) => k + 1);
  }

  return (
    <div className="px-4 sm:px-8 py-8">
      <div className="flex items-baseline gap-2 mb-6 min-w-0">
        <h1 className={`fr-h1${filtering && tx(true, false) ? " is-ja" : ""} text-neutral-100 shrink-0`}>{filtering ? tx("検索結果", "Results") : "Posts"}</h1>
        {!anyFilter && teamCount > 1 && activeTeamName && (
          <span className="fr-team text-neutral-500 truncate min-w-0" title={activeTeamName}>
            {activeTeamName}
          </span>
        )}
        <div className="ml-auto shrink-0 self-start flex items-center gap-2">
          {!selecting && (groups.length > 0 || tags.length > 0) && (
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={filterOpen}
              aria-label={filterCount > 0 ? tx(`絞り込み（${filterCount}件選択中）`, `Filter (${filterCount} on)`) : undefined}
              className={`fr-edit${filterCount > 0 ? " is-on" : ""} h-8 px-3 rounded-lg text-sm font-semibold transition inline-flex items-center gap-1.5`}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden className="block">
                <path d="M1.5 3.5h11M3.5 7h7M5.5 10.5h3" />
              </svg>
              <span>{tx("絞り込み", "Filter")}</span>
              {filterCount > 0 && <span className="tabular-nums">{filterCount}</span>}
            </button>
          )}
          {isAdmin && !filtering && filteredPosts.length > 1 && (
            <button
              type="button"
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
              className={`fr-edit${selecting ? " is-on" : ""} h-8 px-3 rounded-lg text-sm font-semibold transition`}
            >
              {selecting ? tx("完了", "Done") : tx("編集", "Edit")}
            </button>
          )}
        </div>
      </div>
      {selecting && (
        <p className="-mt-3 mb-5 text-sm text-neutral-400">{tx("統合するスレッドを選んでください（2つ以上）", "Choose the threads to merge (2 or more)")}</p>
      )}

      {/* What is currently narrowing the board. The controls themselves are in
          the menu, so this row is what tells you a filter is on — and each chip
          removes itself, without reopening the menu. */}
      {anyFilter && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          {activeGroup && (
            <button
              onClick={() => setActiveGroupId(null)}
              aria-label={tx(`${activeGroup.name} の絞り込みを解除`, `Remove filter: ${activeGroup.name}`)}
              style={groupBandStyle(activeGroup.color ?? accent)}
              className="fr-gchip is-small"
            >
              <span>{activeGroup.name}</span>
              <span aria-hidden className="text-sm leading-none opacity-70">
                ×
              </span>
            </button>
          )}

          {activeTags.map((name) => (
            <button
              key={name}
              onClick={() => toggleTag(name)}
              aria-label={tx(`#${name} の絞り込みを解除`, `Remove filter: #${name}`)}
              style={{
                backgroundColor: hexAlpha(colorMap.get(name), 0.16) ?? "var(--lift-2)",
                color: colorMap.get(name) ?? "var(--n-200)",
              }}
              className="fr-tchip is-small rounded-full transition hover:brightness-125"
            >
              <span>#{name}</span>
              <span aria-hidden className="text-sm leading-none opacity-70">
                ×
              </span>
            </button>
          ))}

          {searchTerm && (
            <button
              onClick={() => setTitleQuery("")}
              aria-label={tx("タイトル検索を解除", "Clear the title search")}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border border-line bg-lift text-neutral-300 backdrop-blur-md transition hover:bg-lift-2"
            >
              {tx(`「${titleQuery.trim()}」`, `“${titleQuery.trim()}”`)}
              <span aria-hidden className="text-sm leading-none opacity-70">
                ×
              </span>
            </button>
          )}

          <button
            onClick={clearFilters}
            className="px-3 py-1 rounded-full text-xs text-neutral-400 hover:text-neutral-100 transition"
          >
            {tx("絞り込みを解除", "Clear filters")}
          </button>
        </div>
      )}

      {filtering ? (
        // Filtered / search results: whole posts first, then the matching clips.
        mediaItems.length === 0 && matchedPosts.length === 0 ? (
          <div className="text-center py-12 text-neutral-500">
            <p className="mb-2">
              {activeTags.length > 0 ? tx(`${tagLabel} に一致する結果はありません`, `No results for ${tagLabel}`) : tx("一致する結果はありません", "No results")}
            </p>
            <button
              onClick={clearFilters}
              className="text-neutral-400 hover:text-neutral-200 text-sm transition"
            >
              {tx("絞り込みを解除", "Clear filters")}
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {matchedPosts.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-neutral-400 mb-3">
                  {tx("ポスト", "Posts")} <span className="text-neutral-600">({matchedPosts.length})</span>
                </h2>
                <div className="fr-list">
                  {matchedPosts.map((post) => (
                    <PostCard key={post.id} post={post} colorMap={colorMap} accent={accent} ev={eventMarks.get(post.id)} />
                  ))}
                </div>
              </section>
            )}

            {mediaItems.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-neutral-400 mb-3">
                  {tx("スレッド", "Threads")} <span className="text-neutral-600">({mediaItems.length})</span>
                </h2>
                <div className="space-y-6">
                  {mediaItems.map(({ key, post, title, items }) => (
                    // Tapping the card (anywhere but the player or a link) opens
                    // the post the clip belongs to.
                    <div
                      key={key}
                      role="link"
                      tabIndex={0}
                      onClick={(e) => {
                        const el = e.target as HTMLElement;
                        if (el.closest("a,button,video,iframe,input,select,textarea")) return;
                        router.push(`/posts/${post.id}`);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && e.target === e.currentTarget) {
                          router.push(`/posts/${post.id}`);
                        }
                      }}
                      className="glass rounded-xl p-4 cursor-pointer hover:border-line-strong transition"
                    >
                      {title && (
                        <h3 className="text-sm font-semibold text-neutral-200 mb-2">{title}</h3>
                      )}
                      <div className="space-y-3">
                        {items.map(({ block, index }) =>
                          block.type === "text" ? (
                            <p
                              key={index}
                              className="text-sm text-neutral-300 leading-relaxed whitespace-pre-line"
                            >
                              {block.content}
                            </p>
                          ) : (
                            <div key={index}>
                              <MediaBlock block={block} />
                              <MediaTagList
                                tags={"tags" in block ? block.tags : undefined}
                                colorMap={colorMap}
                              />
                            </div>
                          )
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 mt-3">
                        {post.group && <GroupBadge group={post.group} />}
                        <Link
                          href={`/posts/${post.id}`}
                          className="text-neutral-400 hover:text-neutral-200 transition truncate min-w-0 max-w-full"
                        >
                          {post.title}
                        </Link>
                        <span className="whitespace-nowrap">· {post.author.name}</span>
                        <time className="whitespace-nowrap">
                          · {new Date(post.createdAt).toLocaleDateString("en-US")}
                        </time>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      ) : filteredPosts.length === 0 ? (
        // Default view: posts.
        <div className="text-center py-12 text-neutral-500">
          {posts.length === 0 ? (
            <>
              <p className="mb-2">No posts yet</p>
              <Link href="/posts/new" className="text-neutral-400 hover:text-neutral-200 text-sm transition">
                Create your first post
              </Link>
            </>
          ) : (
            <p>No posts match your filter</p>
          )}
        </div>
      ) : (
        <div className="fr-list">
          {filteredPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              colorMap={colorMap}
              accent={accent}
              ev={eventMarks.get(post.id)}
              selecting={selecting}
              selected={selected.includes(post.id)}
              onToggle={() => toggleSelected(post.id)}
            />
          ))}
        </div>
      )}

      {/* Merge mode's action bar, above the phone tab bar (and the schedule app's menu when embedded). */}
      {selecting && (
        <div className="fr-mergebar fixed inset-x-0 z-[55] flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto glass-strong rounded-full pl-5 pr-1.5 h-12 flex items-center gap-3">
            <span className="text-sm text-neutral-300 tabular-nums whitespace-nowrap">{selected.length} {tx("件選択", "selected")}</span>
            <button
              type="button"
              disabled={selected.length < 2}
              onClick={openMerge}
              className="h-9 px-4 rounded-full text-sm font-semibold bg-[#ff5100] text-white transition hover:brightness-110 disabled:bg-white/10 disabled:text-neutral-500"
            >
              {tx("統合", "Merge")}
            </button>
          </div>
        </div>
      )}

      {filterOpen && (
        <FilterSheet
          onClose={closeFilter}
          groups={groups}
          tags={tags}
          accent={accent}
          count={filtering ? matchedPosts.length + mediaItems.length : filteredPosts.length}
        />
      )}

      {mergeOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center p-4"
          onClick={() => !merging && setMergeOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="merge-title"
            className="glass-strong w-full max-w-md rounded-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="merge-title" className="text-base font-semibold text-neutral-100 mb-1">
              {tx("スレッドを統合", "Merge threads")}
            </h2>
            <p className="text-sm text-neutral-400 mb-4">
              {tx("残すスレッドを選んでください。ほかのスレッドの動画・テキスト・コメントはその後ろに移り、元のスレッドはなくなります。", "Choose the thread to keep. The videos, text and comments of the others move to the end of it, and those threads are removed.")}
            </p>
            <div className="space-y-2 mb-5 max-h-[45vh] overflow-y-auto">
              {selectedPosts.map((p) => (
                <label
                  key={p.id}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 cursor-pointer transition ${
                    keepId === p.id ? "bg-white/[0.12]" : "bg-white/[0.04] hover:bg-white/[0.08]"
                  }`}
                >
                  <input
                    type="radio"
                    name="keep"
                    checked={keepId === p.id}
                    onChange={() => setKeepId(p.id)}
                    className="accent-[#ff5100] shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-neutral-100 break-words">{p.title}</span>
                    <span className="block text-xs text-neutral-500">
                      {p.author.name} · {new Date(p.createdAt).toLocaleDateString("en-US")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {mergeError && <p className="text-sm text-red-400 mb-3">{mergeError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={merging}
                onClick={() => setMergeOpen(false)}
                className="h-9 px-4 rounded-lg text-sm text-neutral-300 bg-white/[0.07] hover:bg-white/10 transition"
              >
                {tx("キャンセル", "Cancel")}
              </button>
              <button
                type="button"
                disabled={merging || !keepId}
                onClick={doMerge}
                className="h-9 px-4 rounded-lg text-sm font-semibold bg-[#ff5100] text-white hover:brightness-110 transition disabled:opacity-60"
              >
                {merging ? tx("統合中…", "Merging…") : tx(`${selectedPosts.length} 件を統合`, `Merge ${selectedPosts.length}`)}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
