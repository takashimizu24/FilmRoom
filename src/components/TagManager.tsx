"use client";

import { useTx } from "@/components/LangContext";
import { useEffect, useState } from "react";
import { contrastText } from "@/lib/color";
import { useIme } from "@/lib/ime";

interface Tag {
  name: string;
  count: number;
  color: string | null;
  tagGroupId: string | null;
}

interface TagGroup {
  id: string;
  name: string;
}

const UNGROUPED = "__ungrouped__";

export default function TagManager({ teamId }: { teamId: string }) {
  const tx = useTx();
  const [tags, setTags] = useState<Tag[]>([]);
  const [groups, setGroups] = useState<TagGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [newGroup, setNewGroup] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { imeProps, composing } = useIme();

  useEffect(() => {
    Promise.all([
      fetch(`/api/tags?teamId=${teamId}`).then((r) => (r.ok ? r.json() : [])),
      fetch(`/api/tag-groups?teamId=${teamId}`).then((r) => (r.ok ? r.json() : [])),
    ]).then(([t, g]) => {
      setTags(Array.isArray(t) ? t : []);
      setGroups(Array.isArray(g) ? g : []);
      setLoading(false);
    });
  }, [teamId]);

  async function setColor(name: string, color: string | null) {
    setTags((prev) => prev.map((t) => (t.name === name ? { ...t, color } : t)));
    await fetch(`/api/tags`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId, name, color }),
    });
  }

  async function setGroup(name: string, tagGroupId: string | null) {
    setTags((prev) => prev.map((t) => (t.name === name ? { ...t, tagGroupId } : t)));
    await fetch(`/api/tags`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId, name, tagGroupId }),
    });
  }

  async function addGroup(e: React.FormEvent) {
    e.preventDefault();
    const name = newGroup.trim();
    if (!name || creating) return;
    setCreating(true);
    setError(null);
    const res = await fetch(`/api/tag-groups`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId, name }),
    });
    setCreating(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || tx("グループを作成できませんでした", "Couldn’t create the group"));
      return;
    }
    const created: TagGroup = await res.json();
    setGroups((prev) => [...prev, created]);
    setNewGroup("");
  }

  async function removeGroup(g: TagGroup) {
    if (!window.confirm(tx(`グループ「${g.name}」を削除しますか？（タグ自体は残ります）`, `Delete the group “${g.name}”? (Its tags stay.)`))) return;
    const res = await fetch(`/api/tag-groups?id=${g.id}`, { method: "DELETE" });
    if (!res.ok) return;
    setGroups((prev) => prev.filter((x) => x.id !== g.id));
    setTags((prev) => prev.map((t) => (t.tagGroupId === g.id ? { ...t, tagGroupId: null } : t)));
  }

  // Tags listed under their group, with the ungrouped ones last.
  const sections = [
    ...groups.map((g) => ({ key: g.id, title: g.name, group: g, items: tags.filter((t) => t.tagGroupId === g.id) })),
    { key: UNGROUPED, title: tx("未分類", "Ungrouped"), group: null, items: tags.filter((t) => !t.tagGroupId) },
  ].filter((s) => s.group !== null || s.items.length > 0);

  return (
    <div className="glass rounded-xl overflow-hidden mt-6">
      <div className="bg-lift px-4 py-3 border-b border-line">
        <h2 className="font-semibold text-neutral-300">{tx("タグ", "Tags")}</h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          {tx("グループを作ると、タグが増えても一覧が見やすくなります。", "Groups keep the list easy to read as tags grow.")}
        </p>
      </div>

      {loading ? (
        <div className="px-4 py-3 text-sm text-neutral-500">Loading...</div>
      ) : (
        <>
          <div className="px-4 py-3 border-b border-line">
            <form onSubmit={addGroup} className="flex gap-2">
              <input
                type="text"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                {...imeProps}
                // Enter submits this form implicitly; while converting kana it
                // only means "use this candidate".
                onKeyDown={(e) => {
                  if (e.key === "Enter" && composing(e)) e.preventDefault();
                }}
                placeholder={tx("新しいタググループ名（例：オフェンス）", "New tag group (e.g. Offense)")}
                className="flex-1 min-w-0 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm text-neutral-100 placeholder-neutral-500 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
              />
              <button
                type="submit"
                disabled={creating || !newGroup.trim()}
                className="shrink-0 px-4 py-2 bg-cta hover:bg-cta-hover disabled:opacity-40 rounded-lg text-sm text-cta-ink transition"
              >
                {tx("追加", "Add")}
              </button>
            </form>
            {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
          </div>

          {tags.length === 0 ? (
            <div className="px-4 py-3 text-sm text-neutral-500">
              {tx("まだタグがありません。投稿やクリップにタグを付けるとここに表示されます。", "No tags yet. Tags put on posts and clips show up here.")}
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.key}>
                <div className="px-4 py-2 bg-lift border-b border-line flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-neutral-400">
                    {section.title}{" "}
                    <span className="text-neutral-600 font-normal">({section.items.length})</span>
                  </h3>
                  <div className="flex-1" />
                  {section.group && (
                    <button
                      onClick={() => removeGroup(section.group!)}
                      className="text-xs text-neutral-500 hover:text-red-300 transition"
                    >
                      {tx("グループを削除", "Delete group")}
                    </button>
                  )}
                </div>

                {section.items.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-neutral-600">
                    {tx("このグループのタグはまだありません。下のタグの「グループ」から選ぶと入ります。", "No tags in this group yet. Add one with the group menu next to a tag below.")}
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {section.items.map((t) => (
                      <li key={t.name} className="px-4 py-3 flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center px-2.5 py-1 rounded-full text-xs"
                          style={{
                            // A coloured tag is a solid chip, so contrastText
                            // already suits either theme; only the uncoloured
                            // fallback needs to follow the theme.
                            backgroundColor: t.color || "var(--n-800)",
                            color: t.color ? contrastText(t.color) : "var(--n-400)",
                          }}
                        >
                          #{t.name}
                        </span>
                        <span className="text-xs text-neutral-600">({t.count})</span>
                        <div className="flex-1" />

                        <select
                          value={t.tagGroupId ?? ""}
                          onChange={(e) => setGroup(t.name, e.target.value || null)}
                          aria-label={tx(`#${t.name} のグループ`, `Group of #${t.name}`)}
                          className="shrink-0 max-w-[9rem] bg-neutral-800 border border-neutral-700 rounded-lg text-xs text-neutral-300 px-2 py-1.5 focus:ring-2 focus:ring-neutral-500 focus:border-transparent"
                        >
                          <option value="">{tx("未分類", "Ungrouped")}</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="color"
                          value={t.color || "#3b82f6"}
                          onChange={(e) => setColor(t.name, e.target.value)}
                          className="w-8 h-8 rounded cursor-pointer bg-transparent border border-neutral-700 p-0 shrink-0"
                          title={tx("色を選ぶ", "Choose a colour")}
                        />
                        {t.color && (
                          <button
                            onClick={() => setColor(t.name, null)}
                            className="text-xs text-neutral-500 hover:text-neutral-300 transition shrink-0"
                          >
                            Clear
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}
