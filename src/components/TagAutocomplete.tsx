"use client";

import { useEffect, useRef, useState } from "react";
import { useIme } from "@/lib/ime";
import { hueText } from "@/lib/color";
import { useTx } from "@/components/LangContext";

type Suggestion = { name: string; color?: string | null };

// A tag input with an "Add" button and a predictive dropdown of tags already
// used on the team (excluding ones already added). Pressing Enter/comma or
// clicking Add adds the typed text; picking a suggestion adds that tag.
export default function TagAutocomplete({
  onAdd,
  suggestions,
  existing,
  placeholder,
  size = "md",
  buttonLabel,
}: {
  onAdd: (name: string) => void;
  suggestions: Suggestion[];
  existing: string[];
  placeholder?: string;
  size?: "md" | "sm";
  buttonLabel?: string;
}) {
  const tx = useTx();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const { imeProps, composing } = useIme();

  const q = text.trim().toLowerCase();
  const existingSet = new Set(existing.map((t) => t.toLowerCase()));
  const filtered = suggestions
    .filter((s) => !existingSet.has(s.name.toLowerCase()) && (q === "" || s.name.toLowerCase().includes(q)))
    .slice(0, 8);

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  function add(name: string) {
    const v = name.trim();
    if (!v) return;
    onAdd(v);
    setText("");
    setActive(-1);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    // Mid-conversion the Enter belongs to the IME, not to us: taking it would
    // add the unconverted kana as a tag and blank the field the user is still
    // typing in. The arrows are the IME's candidate list for the same reason.
    if (composing(e)) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (open && active >= 0 && filtered[active]) add(filtered[active].name);
      else add(text);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) {
        setOpen(true);
        setActive((a) => Math.min(a + 1, filtered.length - 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const inputCls = `fr-in${size === "sm" ? " is-sm" : ""}`;
  const btnCls = `fr-btn${size === "sm" ? " is-sm" : ""}`;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          {...imeProps}
          placeholder={placeholder}
          className={inputCls}
        />
        <button type="button" onClick={() => add(text)} className={btnCls}>
          {buttonLabel ?? tx("追加", "Add")}
        </button>
      </div>
      {open && filtered.length > 0 && (
        <ul className="fr-sugg">
          {filtered.map((s, i) => (
            <li key={s.name}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(s.name)}
                onMouseEnter={() => setActive(i)}
                className={`${i === active ? "is-on" : ""}${s.color ? " fr-hue" : ""}`}
                style={hueText(s.color, { dark: [0x4b, 0x4b, 0x47] })}
              >
                #{s.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
