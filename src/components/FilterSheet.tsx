"use client";

import { useTx } from "@/components/LangContext";
import { useEffect, useRef } from "react";
import { useBoardFilter } from "./BoardFilterContext";
import FilterControls, { type FilterGroup, type FilterTag } from "./FilterControls";

/**
 * The board's own filter: the group and tag pickers in a sheet that rises from the bottom on a phone and sits in
 * the middle on a wider screen. The list behind follows each pick, and the button says how many are left.
 */
export default function FilterSheet({
  onClose,
  groups,
  tags,
  accent,
  count,
}: {
  onClose: () => void;
  groups: FilterGroup[];
  tags: FilterTag[];
  accent: string;
  count: number;
}) {
  const tx = useTx();
  const { activeGroupId, setActiveGroupId, activeTags, setActiveTags } = useBoardFilter();
  const panel = useRef<HTMLDivElement>(null);
  const any = activeGroupId !== null || activeTags.length > 0;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener?.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="fr-fsheet fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="filter-title"
        className="fr-fpanel glass-strong w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl flex flex-col outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <h2 id="filter-title" className="text-base font-semibold text-neutral-100">
            {tx("絞り込み", "Filter")}
          </h2>
          {any && (
            <button
              type="button"
              onClick={() => {
                setActiveGroupId(null);
                setActiveTags([]);
              }}
              className="h-8 px-2 -mr-2 text-sm text-neutral-400 hover:text-neutral-100 transition"
            >
              {tx("すべて解除", "Clear all")}
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <FilterControls groups={groups} tags={tags} accent={accent} />
        </div>
        <div className="px-4 pt-3">
          <button type="button" onClick={onClose} className="fr-fdone w-full h-11 rounded-xl text-sm font-semibold transition">
            {tx(`${count} 件を表示`, `Show ${count}`)}
          </button>
        </div>
      </div>
    </div>
  );
}
