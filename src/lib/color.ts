import type { CSSProperties } from "react";

/** Accepts #rgb or #rrggbb (case-insensitive). Null/empty means "no color". */
export function normalizeHexColor(input: unknown): string | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input !== "string") return null;
  const v = input.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) return v.toLowerCase();
  return null;
}

/** Turns a hex colour into an `rgba(...)` string at the given alpha, or null. */
export function hexAlpha(hex: unknown, alpha: number): string | null {
  const norm = normalizeHexColor(hex);
  if (!norm) return null;
  let h = norm.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Returns "#000" or "#fff" for best contrast text on the given hex background. */
export function contrastText(hex?: string | null): string {
  if (!hex) return "#e5e5e5";
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  // Relative luminance (sRGB, simple)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? "#111111" : "#ffffff";
}

/** Ink for text set on a solid fill of this colour: near-black on bright fills, white on deep ones. */
export function inkOn(hex?: string | null): string {
  const norm = normalizeHexColor(hex);
  if (!norm) return "#ffffff";
  let h = norm.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5 ? "#0c0c0c" : "#ffffff";
}

/** The schedule app's team colour: women's blue, otherwise (men's) orange. Also stands in for a group with no colour. */
export function teamAccent(teamName?: string | null): string {
  return /女|women|ladies/i.test(teamName ?? "") ? "#5979ff" : "#ff5100";
}

type RGB = [number, number, number];

function toRgb(hex: string): RGB {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}

function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: RGB, b: RGB): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;

const READABLE = 4.5;

/** The same hue and saturation at another lightness (0-1). */
function atLightness(rgb: RGB, l: number): RGB {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const l0 = max - d / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (n + h * 2) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  }) as RGB;
}

/** The colour itself where it reads on this ground; otherwise lighter (or deeper) only as far as it takes, its hue kept. */
function readableOn(color: RGB, ground: RGB, step: 1 | -1): string {
  let c = color;
  let l = (Math.max(...color) + Math.min(...color)) / 510;
  while (contrast(c, ground) < READABLE && (step > 0 ? l < 1 : l > 0)) {
    l = Math.min(1, Math.max(0, l + step * 0.01));
    c = atLightness(color, l);
  }
  return `rgb(${c.join(", ")})`;
}

// The ground tags sit on: the card in the dark theme, the paler grey in the light one.
const DARK: RGB = [0x36, 0x36, 0x33];
const LIGHT: RGB = [0xef, 0xee, 0xea];

/**
 * Text in a colour the user chose for a tag, kept readable in both themes. Goes with the `fr-hue` class, which picks
 * the one for the current theme. `wash`: how strongly the same colour is laid behind the text. `dark`: another dark ground.
 */
export function hueText(hex: unknown, { wash = 0, dark = DARK }: { wash?: number; dark?: RGB } = {}): CSSProperties | undefined {
  const norm = normalizeHexColor(hex);
  if (!norm) return undefined;
  const c = toRgb(norm);
  return {
    "--hue-d": readableOn(c, mix(dark, c, wash), 1),
    "--hue-l": readableOn(c, mix(LIGHT, c, wash), -1),
  } as CSSProperties;
}
