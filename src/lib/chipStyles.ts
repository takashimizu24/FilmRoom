import type { CSSProperties } from "react";
import { hexAlpha, hueText, inkOn } from "./color";

// A tag pill in a filter list: faint wash of its own colour, ring and text
// turning up when it is the active filter. The text colour comes from the `fr-hue` class.
export function tagPillStyle(color: string | null, selected: boolean): CSSProperties | undefined {
  if (!color) return undefined;
  return {
    backgroundColor: hexAlpha(color, selected ? 0.32 : 0.16) ?? undefined,
    borderColor: hexAlpha(color, selected ? 0.75 : 0.4) ?? undefined,
    ...hueText(color, { wash: selected ? 0.32 : 0.16 }),
  };
}

export const tagPillClass = "px-3 py-1 rounded-full text-xs border backdrop-blur-md transition";

export function tagPillFallback(selected: boolean) {
  return selected
    ? "bg-lift-3 border-line-strong text-neutral-100"
    : "bg-lift border-line text-neutral-400 hover:bg-lift-2";
}

// A group in a filter, finished like the band on its card: solid in the group's colour, the same face and ink.
// No colour given: the plain grey of a card without a group.
export function groupBandStyle(color: string | null): CSSProperties | undefined {
  return color ? ({ "--gc": color, "--gt": inkOn(color) } as CSSProperties) : undefined;
}
