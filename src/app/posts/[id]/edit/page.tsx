"use client";

import { useTx } from "@/components/LangContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import BlockEditor from "@/components/BlockEditor";
import TagAutocomplete from "@/components/TagAutocomplete";
import SchedulePicker, { useSchedule } from "@/components/SchedulePicker";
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
      setError("Please add some content");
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
      setError(data.error || "Failed to save changes");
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
    if (!confirm("Delete this post? This cannot be undone.")) return;
    setDeleting(true);
    // the schedule's links to this post go with it (best effort: a stale link only leads to a missing post)
    await sched.unlinkAll();
    const res = await fetch(`/api/posts/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/timeline");
    } else {
      setDeleting(false);
      alert("Failed to delete the post. Please try again.");
    }
  }

  if (status === "loading" || loading) {
    return <div className="max-w-3xl mx-auto px-4 py-12 text-center text-neutral-500">Loading...</div>;
  }

  if (!session) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center text-neutral-500">
        Please log in to edit
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center text-neutral-500">
        <p className="mb-2">{tx("この投稿を編集できるのは、投稿者とチーム管理者のみです。", "Only the author and team admins can edit this post.")}</p>
        <Link href={`/posts/${id}`} className="text-neutral-400 hover:text-neutral-200 text-sm transition">
          Back to post
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <UnsavedChangesGuard dirty={dirty} onSave={savePost} />
      <h1 className="text-2xl font-bold text-neutral-100 mb-6">Edit Post</h1>
      {error && (
        <div className="bg-red-900/30 text-red-400 p-3 rounded-lg mb-4 text-sm">{error}</div>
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
        className="space-y-5"
      >
        <div>
          <label className="block text-sm font-medium text-neutral-400 mb-1">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="w-full px-4 py-2 border border-neutral-700 rounded-lg text-neutral-100 bg-neutral-800 placeholder-neutral-500 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
          />
        </div>

        {groups.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-neutral-400 mb-1">Group</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full px-4 py-2 border border-neutral-700 rounded-lg text-neutral-100 bg-neutral-800 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
            >
              <option value="">No group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <SchedulePicker s={sched} />

        <div>
          <label className="block text-sm font-medium text-neutral-400 mb-1">Tags</label>
          <div className="mb-2">
            <TagAutocomplete
              onAdd={(name) => {
                if (!tags.includes(name)) setTags([...tags, name]);
              }}
              suggestions={tagSuggestions}
              existing={tags}
              placeholder="e.g. offense, Q3"
            />
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="flex items-center gap-1.5 px-3 py-1 bg-neutral-800 rounded-full text-xs text-neutral-300"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => setTags(tags.filter((t) => t !== tag))}
                    className="text-neutral-500 hover:text-neutral-300"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-neutral-400 mb-2">Content</label>
          <div className="pl-10">
            <BlockEditor
              blocks={blocks}
              onChange={setBlocks}
              tagSuggestions={tagSuggestions}
              mediaLibrary={mediaLibrary}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 bg-cta text-cta-ink py-3 rounded-lg hover:bg-cta-hover disabled:opacity-50 transition font-medium"
          >
            {submitting ? "Saving..." : "Save Changes"}
          </button>
          <Link
            href={`/posts/${id}`}
            data-allow-unsaved
            className="px-6 py-3 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300 transition text-center"
          >
            Cancel
          </Link>
        </div>

        {canManage && (
          <div className="pt-4 border-t border-neutral-800">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="w-full px-4 py-2.5 bg-neutral-900 hover:bg-red-900 border border-neutral-800 hover:border-red-800 rounded-lg text-sm text-neutral-500 hover:text-red-200 transition disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Delete this post"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
