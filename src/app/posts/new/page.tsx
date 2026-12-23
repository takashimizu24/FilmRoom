"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import PostFields from "@/components/PostFields";
import { useTx } from "@/components/LangContext";
import { useSchedule } from "@/components/SchedulePicker";
import type { MediaItem } from "@/components/MediaPicker";
import type { Block } from "@/lib/types";

interface Team {
  id: string;
  name: string;
}

interface Group {
  id: string;
  name: string;
  color: string | null;
}

interface TagSuggestion {
  name: string;
  color: string | null;
}

export default function NewPostPage() {
  const tx = useTx();
  const { data: session } = useSession();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState<Block[]>([{ type: "text", content: "" }]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagSuggestions, setTagSuggestions] = useState<TagSuggestion[]>([]);
  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamId, setTeamId] = useState<string>("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const sched = useSchedule();

  useEffect(() => {
    if (!session) return;
    fetch("/api/teams")
      .then((res) => res.json())
      .then((data: Team[]) => {
        setTeams(data);
        const cookieId = document.cookie.match(/activeTeamId=([^;]+)/)?.[1];
        setTeamId(cookieId && data.some((t) => t.id === cookieId) ? cookieId : data[0]?.id ?? "");
      });
  }, [session]);

  useEffect(() => {
    if (!teamId) return;
    fetch(`/api/groups?teamId=${teamId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Group[]) => {
        setGroups(Array.isArray(data) ? data : []);
        setGroupId((prev) => (data.some((g) => g.id === prev) ? prev : ""));
      });
    fetch(`/api/tags?teamId=${teamId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: TagSuggestion[]) =>
        setTagSuggestions(Array.isArray(data) ? data.map((t) => ({ name: t.name, color: t.color })) : [])
      )
      .catch(() => setTagSuggestions([]));
    fetch(`/api/media?teamId=${teamId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: MediaItem[]) => setMediaLibrary(Array.isArray(data) ? data : []))
      .catch(() => setMediaLibrary([]));
  }, [teamId]);

  if (!session) {
    return (
      <div className="fr-page fr-note">
        {tx("投稿するにはログインしてください", "Please log in to post")}
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const nonEmptyBlocks = blocks.filter((b) => {
      if (b.type === "text") return b.content.trim().length > 0;
      if (b.type === "youtube") return b.url.trim().length > 0;
      return true;
    });

    if (nonEmptyBlocks.length === 0) {
      setError(tx("内容を入力してください", "Please add some content"));
      return;
    }

    if (!teamId) {
      setError(tx("チームを選んでください", "Please select a team"));
      return;
    }

    setSubmitting(true);
    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, blocks: nonEmptyBlocks, teamId, tags, groupId: groupId || null }),
    });

    setSubmitting(false);

    if (!res.ok) {
      const data = await res.json();
      setError(data.error || tx("投稿できませんでした", "Failed to create post"));
      return;
    }

    const post = await res.json();
    // the post is saved; a failed schedule link is only said, on the post's edit screen, where it can be tried again
    const linkErr = await sched.save(post.id);
    router.push(linkErr ? `/posts/${post.id}/edit?link=${encodeURIComponent(linkErr)}` : `/posts/${post.id}`);
  }

  return (
    <div className="fr-page is-form">
      <h1 className="fr-h1 text-neutral-100">New Post</h1>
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
          team={{ options: teams, value: teamId, onChange: setTeamId }}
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
            {submitting ? tx("投稿中…", "Posting…") : tx("投稿する", "Post")}
          </button>
        </div>
      </form>
    </div>
  );
}
