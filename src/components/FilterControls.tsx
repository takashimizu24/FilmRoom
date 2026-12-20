"use client";

import { useTx } from "@/components/LangContext";
import { useBoardFilter } from "./BoardFilterContext";
import {
  groupBandStyle,
  tagPillClass,
  tagPillFallback,
  tagPillStyle,
} from "@/lib/chipStyles";

export interface FilterGroup {
  id: string;
  name: string;
  color: string | null;
  count: number;
}

export interface FilterTag {
  name: string;
  count: number;
  color: string | null;
  tagGroupId?: string | null;
  tagGroupName?: string | null;
}

const Check = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="block shrink-0">
    <path d="M1.4 5.4 3.9 7.9 8.6 2.1" />
  </svg>
);

/** The group and tag pickers, shared by the header's menu and the board's filter sheet. */
export default function FilterControls({
  groups,
  tags,
  accent,
  onPick,
}: {
  groups: FilterGroup[];
  tags: FilterTag[];
  /** The team colour, which a group without its own takes (as on the cards). */
  accent: string;
  onPick?: () => void;
}) {
  const tx = useTx();
  const {
    activeGroupId,
    setActiveGroupId,
    activeTags,
    toggleTag,
    setActiveTags,
    matchMode,
    setMatchMode,
  } = useBoardFilter();

  // Tags listed under their group so the list stays readable as it grows;
  // ungrouped ones last, and unlabelled when they're the only ones.
  const tagSections = (() => {
    const byGroup = new Map<string, { key: string; title: string | null; items: FilterTag[] }>();
    const ungrouped: FilterTag[] = [];
    for (const tag of tags) {
      if (!tag.tagGroupId) {
        ungrouped.push(tag);
        continue;
      }
      const section = byGroup.get(tag.tagGroupId) ?? {
        key: tag.tagGroupId,
        title: tag.tagGroupName ?? null,
        items: [],
      };
      section.items.push(tag);
      byGroup.set(tag.tagGroupId, section);
    }
    const grouped = [...byGroup.values()];
    if (ungrouped.length > 0) {
      grouped.push({
        key: "__ungrouped__",
        title: grouped.length > 0 ? tx("未分類", "Ungrouped") : null,
        items: ungrouped,
      });
    }
    return grouped;
  })();

  return (
    <>
      {groups.length > 0 && (
        <section className="px-4 pb-4">
          <h2 className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
            {tx("グループ", "Groups")}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                setActiveGroupId(null);
                onPick?.();
              }}
              aria-pressed={activeGroupId === null}
              className={`fr-gchip is-plain${activeGroupId === null ? "" : " is-off"}`}
            >
              {activeGroupId === null && <Check />}
              <span>{tx("すべて", "All")}</span>
            </button>
            {groups.map((g) => {
              const active = activeGroupId === g.id;
              return (
                <button
                  key={g.id}
                  onClick={() => {
                    setActiveGroupId(active ? null : g.id);
                    onPick?.();
                  }}
                  aria-pressed={active}
                  style={groupBandStyle(g.color ?? accent)}
                  className={`fr-gchip${activeGroupId === null || active ? "" : " is-off"}`}
                >
                  {active && <Check />}
                  <span>
                    {g.name} <small>{g.count}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {tags.length > 0 && (
        <section className="px-4 pb-4 border-t border-line pt-4">
          <h2 className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
            {tx("タグ", "Tags")}
          </h2>

          <div className="mb-3">
            <button
              onClick={() => {
                setActiveTags([]);
                onPick?.();
              }}
              className={`fr-tchip ${tagPillClass} ${tagPillFallback(activeTags.length === 0)}`}
            >
              <span>{tx("すべて", "All")}</span>
            </button>
          </div>

          <div className="space-y-3">
            {tagSections.map((section) => (
              <div key={section.key}>
                {section.title && (
                  <h3 className="text-[11px] font-semibold text-neutral-500 mb-1.5">
                    {section.title}
                  </h3>
                )}
                <div className="flex flex-wrap gap-2">
                  {section.items.map((tag) => {
                    const selected = activeTags.includes(tag.name);
                    return (
                      <button
                        key={tag.name}
                        onClick={() => {
                          toggleTag(tag.name);
                          onPick?.();
                        }}
                        aria-pressed={selected}
                        style={tagPillStyle(tag.color, selected)}
                        className={`fr-tchip ${tagPillClass} ${tag.color ? "" : tagPillFallback(selected)}`}
                      >
                        {selected && <Check />}
                        <span>#{tag.name} ({tag.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {activeTags.length >= 2 && (
            <div className="mt-3 flex items-center gap-2 text-xs text-neutral-400">
              <span>{tx("一致:", "Match:")}</span>
              <div className="inline-flex rounded-lg overflow-hidden">
                <button
                  onClick={() => setMatchMode("and")}
                  className={`px-2.5 py-1 transition ${
                    matchMode === "and"
                      ? "bg-neutral-200 text-neutral-900"
                      : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
                  }`}
                >
                  {tx("すべて", "All")}
                </button>
                <button
                  onClick={() => setMatchMode("or")}
                  className={`px-2.5 py-1 transition ${
                    matchMode === "or"
                      ? "bg-neutral-200 text-neutral-900"
                      : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
                  }`}
                >
                  {tx("いずれか", "Any")}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
