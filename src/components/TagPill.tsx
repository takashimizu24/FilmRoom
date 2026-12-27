import { hueText } from "@/lib/color";

// A single tag: "#name" in its assigned colour, lifted (or deepened) just enough
// to read on the theme's ground; grey when the tag has no colour. No dot, no
// filled background — a quiet hashtag that still hints at its colour.
export default function TagPill({ name, color }: { name: string; color?: string | null }) {
  const hue = hueText(color);
  return (
    <span className={`fr-tagp${hue ? " fr-hue" : ""}`} style={hue ?? { color: "var(--fr-tag-ink)" }}>
      #{name}
    </span>
  );
}
