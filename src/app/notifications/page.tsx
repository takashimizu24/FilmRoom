"use client";

import { useTx, type Tx } from "@/components/LangContext";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { notifSeenKey, markNotificationsSeen } from "@/components/notifications";

interface ActivityItem {
  kind: "post" | "comment";
  id: string;
  postId: string;
  postTitle: string;
  actorId: string;
  actorName: string;
  createdAt: string;
  media: "video" | "image" | null;
  snippet: string | null;
}

function timeAgo(iso: string, tx: Tx): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return tx("たった今", "just now");
  if (m < 60) return tx(`${m}分前`, `${m} min ago`);
  const h = Math.floor(m / 60);
  if (h < 24) return tx(`${h}時間前`, `${h} h ago`);
  const d = Math.floor(h / 24);
  if (d < 7) return tx(`${d}日前`, `${d} d ago`);
  return new Date(iso).toLocaleDateString(tx("ja-JP", "en-US"));
}

function itemLabel(it: ActivityItem, tx: Tx): string {
  if (it.kind === "comment") return tx(`${it.actorName}さんがコメントしました`, `${it.actorName} commented`);
  if (it.media === "video") return tx(`${it.actorName}さんが動画を投稿しました`, `${it.actorName} posted a video`);
  if (it.media === "image") return tx(`${it.actorName}さんが画像を投稿しました`, `${it.actorName} posted an image`);
  return tx(`${it.actorName}さんが投稿を追加しました`, `${it.actorName} added a post`);
}

function Glyph({ it }: { it: ActivityItem }) {
  const base = "shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-sm";
  if (it.kind === "comment")
    return <div className={`${base} bg-sky-500/15 text-sky-300`}>💬</div>;
  if (it.media === "video")
    return <div className={`${base} bg-emerald-500/15 text-emerald-300`}>🎬</div>;
  if (it.media === "image")
    return <div className={`${base} bg-violet-500/15 text-violet-300`}>🖼</div>;
  return <div className={`${base} bg-lift-2 text-neutral-300`}>📝</div>;
}

export default function NotificationsPage() {
  const tx = useTx();
  const { data: session, status } = useSession();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastSeen, setLastSeen] = useState<number>(0);

  useEffect(() => {
    if (status !== "authenticated") return;
    async function load() {
      const teams = await fetch("/api/teams").then((r) => r.json());
      if (!teams.length) {
        setLoading(false);
        return;
      }
      const activeId = document.cookie.match(/activeTeamId=([^;]+)/)?.[1];
      const teamId = teams.some((t: { id: string }) => t.id === activeId) ? activeId : teams[0].id;

      // Read the previous "seen" time before we overwrite it, so we can flag
      // which items are new since the last visit.
      const prev = Number(localStorage.getItem(notifSeenKey(teamId)) ?? 0);
      setLastSeen(prev);

      const data = await fetch(`/api/activity?teamId=${teamId}`).then((r) => (r.ok ? r.json() : []));
      setItems(Array.isArray(data) ? data : []);
      setLoading(false);

      // Opening the screen marks everything up to now as seen (clears the badge).
      markNotificationsSeen(teamId);
    }
    load();
  }, [status]);

  if (status === "loading" || (status === "authenticated" && loading)) {
    return <div className="max-w-2xl mx-auto px-4 py-12 text-center text-neutral-500">Loading...</div>;
  }
  if (status === "unauthenticated") {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center text-neutral-500">
        <Link href="/login" className="text-neutral-300 hover:text-neutral-100 transition">{tx("ログイン", "Log in")}</Link>{tx("してください。", " to continue.")}
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-8 py-8">
      <h1 className="text-2xl font-bold text-neutral-100 mb-6">{tx("お知らせ", "Notifications")}</h1>

      {items.length === 0 ? (
        <div className="text-center py-16 text-neutral-500 text-sm">
          {tx("まだお知らせはありません。", "No notifications yet.")}<br />{tx("動画やコメントが追加されると、ここに表示されます。", "New videos and comments show up here.")}
        </div>
      ) : (
        <ul className="glass rounded-xl divide-y divide-line overflow-hidden">
          {items.map((it) => {
            const isNew = new Date(it.createdAt).getTime() > lastSeen && it.actorId !== session?.user?.id;
            return (
              <li key={`${it.kind}-${it.id}`}>
                <Link
                  href={`/posts/${it.postId}`}
                  className={`flex items-start gap-3 px-4 py-3 transition hover:bg-lift ${isNew ? "bg-sky-500/5" : ""}`}
                >
                  <Glyph it={it} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <span className="text-sm text-neutral-200">{itemLabel(it, tx)}</span>
                      {isNew && <span className="shrink-0 w-2 h-2 rounded-full bg-sky-400 mt-1.5" aria-label={tx("新着", "New")} />}
                    </div>
                    <div className="text-xs text-neutral-400 truncate mt-0.5">{it.postTitle}</div>
                    {it.snippet && (
                      <div className="text-xs text-neutral-500 truncate mt-0.5">{tx(`「${it.snippet}」`, `“${it.snippet}”`)}</div>
                    )}
                  </div>
                  <time className="shrink-0 text-[11px] text-neutral-600 mt-0.5">{timeAgo(it.createdAt, tx)}</time>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
