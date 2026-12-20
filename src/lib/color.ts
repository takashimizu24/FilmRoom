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
