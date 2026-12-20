"use client";

import { useBoardFilter } from "./BoardFilterContext";
import { FolderIcon } from "./GroupBadge";
import {
  groupChipClass,
  groupChipStyle,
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

/** The group and tag pickers, shared by the header's menu and the board's filter sheet. */
export default function FilterControls({
  groups,
  tags,
  onPick,
}: {
  groups: FilterGroup[];
  tags: FilterTag[];
  onPick?: () => void;
}) {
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
        title: grouped.length > 0 ? "未分類" : null,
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
            グループ
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                setActiveGroupId(null);
                onPick?.();
              }}
              style={groupChipStyle(null, activeGroupId === null)}
              className={groupChipClass}
            >
              すべて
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
                    style={groupChipStyle(g.color, active)}
                  className={`${groupChipClass} inline-flex items-center gap-1.5`}
                >
                  {active ? <span aria-hidden>✓</span> : <FolderIcon />}
                  {g.name} ({g.count})
                </button>
              );
            })}
          </div>
        </section>
      )}

      {tags.length > 0 && (
        <section className="px-4 pb-4 border-t border-line pt-4">
          <h2 className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
            タグ
          </h2>

          <div className="mb-3">
            <button
              onClick={() => {
                setActiveTags([]);
                onPick?.();
              }}
              className={`${tagPillClass} ${tagPillFallback(activeTags.length === 0)}`}
            >
              すべて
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
                        className={`${tagPillClass} ${tag.color ? "" : tagPillFallback(selected)}`}
                      >
                        {selected ? "✓ " : ""}#{tag.name} ({tag.count})
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {activeTags.length >= 2 && (
            <div className="mt-3 flex items-center gap-2 text-xs text-neutral-400">
              <span>一致:</span>
              <div className="inline-flex rounded-lg border border-neutral-700 overflow-hidden">
                <button
                  onClick={() => setMatchMode("and")}
                  className={`px-2.5 py-1 transition ${
                    matchMode === "and"
                      ? "bg-neutral-200 text-neutral-900"
                      : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
                  }`}
                >
                  すべて
                </button>
                <button
                  onClick={() => setMatchMode("or")}
                  className={`px-2.5 py-1 transition border-l border-neutral-700 ${
                    matchMode === "or"
                      ? "bg-neutral-200 text-neutral-900"
                      : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
                  }`}
                >
                  いずれか
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
