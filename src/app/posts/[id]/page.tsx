"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import BlockRenderer from "@/components/BlockRenderer";
import { CommentsProvider } from "@/components/CommentsContext";
import CommentSection from "@/components/CommentSection";
import TagList from "@/components/TagList";
import Link from "next/link";
import { useTx } from "@/components/LangContext";
import { inkOn, teamAccent } from "@/lib/color";
import { loadEventMarks, type EventMark } from "@/lib/eventMarks";
import type { Block } from "@/lib/types";

function EditIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

interface Post {
  id: string;
  title: string;
  blocks: Block[];
  createdAt: string;
  authorId: string;
  teamId: string;
  team?: { name: string } | null;
  author: { name: string };
  tags: { id: string; name: string; color?: string | null }[];
  group: { id: string; name: string; color: string | null } | null;
  /** Set by the API: the viewer is the author or a team admin. */
  canManage: boolean;
}

export default function PostPage() {
  const tx = useTx();
  const params = useParams();
  const id = params.id as string;
  const { data: session } = useSession();
  const [post, setPost] = useState<Post | null>(null);
  const [tagColors, setTagColors] = useState<Map<string, string | null>>(new Map());
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  // the practice, tournament or game this post is linked from in the schedule, as on its card on the board
  const [ev, setEv] = useState<EventMark | null>(null);

  useEffect(() => {
    let live = true;
    loadEventMarks().then((m) => live && setEv(m.get(id) ?? null));
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(() => {
    fetch(`/api/posts/${id}`)
      .then((res) => res.json())
      .then((data) => {
        setPost(data);
        setLoading(false);
        // Load the team's tag colours so media tags render with their colour too.
        if (data?.teamId) {
          fetch(`/api/tags?teamId=${data.teamId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((tags: { name: string; color: string | null }[]) => {
              if (Array.isArray(tags)) setTagColors(new Map(tags.map((t) => [t.name, t.color])));
            });
        }
      });
  }, [id]);

  async function handleShare() {
    const url = window.location.href;
    const title = post?.title || "";

    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // ユーザーがキャンセルした場合
      }
    } else {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  if (loading) {
    return (
      <div className="fr-page fr-note">
        {tx("読み込み中…", "Loading…")}
      </div>
    );
  }

  if (!post) {
    return (
      <div className="fr-page fr-note">
        {tx("投稿が見つかりません", "Post not found")}
      </div>
    );
  }

  const band = post.group ? post.group.color ?? teamAccent(post.team?.name) : null;
  const d = new Date(post.createdAt);
  const posted = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;

  return (
    <div className="fr-page">
      <div className="fr-top print:hidden">
        <Link href="/timeline" className="fr-edit fr-top-btn">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8.5 3l-4 4 4 4" />
          </svg>
          <span>{tx("一覧", "Posts")}</span>
        </Link>
        <span className="flex gap-2">
          {/* Editing is the author's and the team admins'; other members read
              and comment. */}
          {session && post.canManage && (
            <Link href={`/posts/${post.id}/edit`} className="fr-edit fr-top-btn">
              <EditIcon />
              <span>{tx("編集", "Edit")}</span>
            </Link>
          )}
          <button type="button" onClick={handleShare} className="fr-edit fr-top-btn">
            {copied ? <CheckIcon /> : <ShareIcon />}
            <span>{copied ? tx("コピーしました", "Copied") : tx("共有", "Share")}</span>
          </button>
        </span>
      </div>

      <CommentsProvider postId={post.id} postAuthorId={post.authorId}>
        <article id="article-content">
          {/* The post's card from the board, opened out: the group's band, the title and all its tags, and the
              bottom row with who posted it, when, and the schedule's event. */}
          <header className="fr-head">
            <div className={`fr-band${band ? "" : " is-plain"}`} style={band ? { ["--gc" as string]: band, ["--gt" as string]: inkOn(band) } : undefined}>
              <span className="fr-gn">{post.group?.name ?? "Post"}</span>
            </div>
            <div className="fr-head-m">
              <h1>{post.title}</h1>
              {post.tags.length > 0 && (
                <TagList
                  tags={post.tags.map((t) => ({
                    name: t.name,
                    color: t.color ?? tagColors.get(t.name) ?? null,
                  }))}
                  max={4}
                />
              )}
            </div>
            <div className="fr-foot">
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
            </div>
          </header>

          <BlockRenderer blocks={post.blocks} tagColors={tagColors} withComments={!!session} />
        </article>

        {session ? (
          <section className="fr-blk fr-cbox print:hidden">
            <div className="fr-blk-h">
              <h2 className="fr-gn">{tx("投稿全体へのコメント", "Comments on the whole post")}</h2>
            </div>
            <div className="fr-blk-b">
              <CommentSection
                blockRef={null}
                emptyText={tx("コメントはまだありません", "No comments yet. Be the first to say something!")}
              />
            </div>
          </section>
        ) : (
          <div className="fr-box fr-cbox fr-note print:hidden">
            <p className="mb-3">{tx("コメントするにはログインしてください", "Log in to join the discussion")}</p>
            <Link href="/login" className="fr-btn">
              {tx("ログイン", "Log in / Sign up")}
            </Link>
          </div>
        )}
      </CommentsProvider>
    </div>
  );
}
