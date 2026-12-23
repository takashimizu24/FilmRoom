"use client";

import { useTx } from "@/components/LangContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import PostFields from "@/components/PostFields";
import { useSchedule } from "@/components/SchedulePicker";
import UnsavedChangesGuard from "@/components/UnsavedChangesGuard";
import type { MediaItem } from "@/components/MediaPicker";
import type { Block } from "@/lib/types";

interface TagSuggestion {
  name: string;
  color: string | null;
}

export default function EditPostPage() {
  const tx = useTx();
  const params = useParams();
  const id = params.id as string;
  const sched = useSchedule(id);
  const router = useRouter();
  const { data: session, status } = useSession();

  const [loading, setLoading] = useState(true);
  // Editing (and deleting) is the author's and the team admins'.
  const [canManage, setCanManage] = useState(false);
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagSuggestions, setTagSuggestions] = useState<TagSuggestion[]>([]);
  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [groupId, setGroupId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // ?link=…: the post was made, but linking it to the schedule failed (see the new post screen)
  useEffect(() => {
    const l = new URLSearchParams(window.location.search).get("link");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (l) setError(tx("投稿は保存しましたが、予定に紐付けられませんでした：", "Saved, but not linked to the schedule: ") + l);
  }, [tx]);
  const [deleting, setDeleting] = useState(false);
  // Snapshot of the loaded post, to detect unsaved edits.
  const initialSnapshot = useRef<string>("");

  useEffect(() => {
    if (status !== "authenticated") return;
    fetch(`/api/posts/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.error) {
          setLoading(false);
          return;
        }
        // The API decides; every member can load a post, but only its author
        // and the team's admins may change it.
        setCanManage(!!data.canManage);
        const tagNames = (data.tags ?? []).map((t: { name: string }) => t.name);
        setTitle(data.title);
        setBlocks(data.blocks);
        setTags(tagNames);
        setGroupId(data.groupId ?? "");
        initialSnapshot.current = JSON.stringify({
          title: data.title,
          blocks: data.blocks,
          tags: tagNames,
          groupId: data.groupId ?? "",
        });
        if (data.teamId) {
          fetch(`/api/groups?teamId=${data.teamId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((gs) => setGroups(Array.isArray(gs) ? gs : []));
          fetch(`/api/tags?teamId=${data.teamId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((ts: TagSuggestion[]) =>
              setTagSuggestions(Array.isArray(ts) ? ts.map((t) => ({ name: t.name, color: t.color })) : [])
            )
            .catch(() => setTagSuggestions([]));
          fetch(`/api/media?teamId=${data.teamId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((ms: MediaItem[]) => setMediaLibrary(Array.isArray(ms) ? ms : []))
            .catch(() => setMediaLibrary([]));
        }
        setLoading(false);
      });
  }, [id, status, session?.user?.id]);

  const dirty = useMemo(() => {
    if (!initialSnapshot.current) return false;
    return (
      JSON.stringify({ title, blocks, tags, groupId: groupId || "" }) !== initialSnapshot.current
    );
  }, [title, blocks, tags, groupId]);

  // Persist the post. Returns whether it saved (used by both the Save button and
  // the "save your changes?" leave guard); it does NOT navigate on its own.
  async function savePost(): Promise<boolean> {
    setError("");

    const nonEmptyBlocks = blocks.filter((b) => {
      if (b.type === "text") return b.content.trim().length > 0;
      if (b.type === "youtube") return b.url.trim().length > 0;
      return true;
    });

    if (nonEmptyBlocks.length === 0) {
      setError(tx("内容を入力してください", "Please add some content"));
      return false;
    }

    setSubmitting(true);
    const res = await fetch(`/api/posts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, blocks: nonEmptyBlocks, tags, groupId: groupId || null }),
    });
    setSubmitting(false);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || tx("保存できませんでした", "Failed to save changes"));
      return false;
    }

    const linkErr = await sched.save(id);
    if (linkErr) {
      setError(tx("投稿は保存しましたが、予定に紐付けられませんでした：", "Saved, but not linked to the schedule: ") + linkErr);
      return false;
    }

    // Mark clean so leaving now doesn't re-prompt.
    initialSnapshot.current = JSON.stringify({ title, blocks: nonEmptyBlocks, tags, groupId: groupId || "" });
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (await savePost()) {
      router.push(`/posts/${id}`);
      router.refresh();
    }
  }

  async function handleDelete() {
    if (!confirm(tx("この投稿を削除しますか？元には戻せません。", "Delete this post? This cannot be undone."))) return;
    setDeleting(true);
    // the schedule's links to this post go with it (best effort: a stale link only leads to a missing post)
    await sched.unlinkAll();
    const res = await fetch(`/api/posts/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/timeline");
    } else {
      setDeleting(false);
      alert(tx("削除できませんでした。もう一度お試しください。", "Failed to delete the post. Please try again."));
    }
  }

  if (status === "loading" || loading) {
    return <div className="fr-page fr-note">{tx("読み込み中…", "Loading…")}</div>;
  }

  if (!session) {
    return (
      <div className="fr-page fr-note">
        {tx("編集するにはログインしてください", "Please log in to edit")}
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="fr-page fr-note">
        <p className="mb-4">{tx("この投稿を編集できるのは、投稿者とチーム管理者のみです。", "Only the author and team admins can edit this post.")}</p>
        <Link href={`/posts/${id}`} className="fr-edit fr-top-btn">
          {tx("投稿に戻る", "Back to post")}
        </Link>
      </div>
    );
  }

  return (
    <div className="fr-page is-form">
      <UnsavedChangesGuard dirty={dirty} onSave={savePost} />
      <h1 className="fr-h1 text-neutral-100">Edit Post</h1>
      {error && (
        <div className="fr-err" role="alert">{error}</div>
      )}
      <form
        onSubmit={handleSubmit}
        // Enter in any single-line field would otherwise submit the whole form
        // (HTML implicit submission). That is never what it means here: with a
        // Japanese IME, Enter only confirms the kana→kanji candidate, so typing
        // a caption or a set title saved the post and navigated away mid-word.
        // Saving is the button's job.
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
            e.preventDefault();
          }
        }}
      >
        <PostFields
          title={title}
          setTitle={setTitle}
          groups={groups}
          groupId={groupId}
          setGroupId={setGroupId}
          sched={sched}
          tags={tags}
          setTags={setTags}
          tagSuggestions={tagSuggestions}
          blocks={blocks}
          setBlocks={setBlocks}
          mediaLibrary={mediaLibrary}
        />
        <div className="fr-acts">
          <button type="submit" disabled={submitting} className="fr-btn is-main is-big">
            {submitting ? tx("保存中…", "Saving…") : tx("保存する", "Save changes")}
          </button>
          <Link href={`/posts/${id}`} data-allow-unsaved className="fr-btn is-ground is-big">
            {tx("キャンセル", "Cancel")}
          </Link>
        </div>
        <button type="button" onClick={handleDelete} disabled={deleting} className="fr-btn is-del">
          {deleting ? tx("削除中…", "Deleting…") : tx("この投稿を削除", "Delete this post")}
        </button>
      </form>
    </div>
  );
}
