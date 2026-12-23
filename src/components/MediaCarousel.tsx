"use client";

import { useRef, useState } from "react";
import type { CarouselItem } from "@/lib/types";
import { UploadedVideo } from "./VideoPlayer";

// "Stacked squares" glyph — signals at a glance that a slide has several items.
function StackIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 16V6a2 2 0 0 1 2-2h10" />
    </svg>
  );
}

const Arrow = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

// A horizontal, swipeable gallery (Instagram-style). Native scroll-snap handles
// the swipe on touch; arrows + dots help on desktop. Each slide is a full-width
// uploaded video or image, so several clips share one vertical slot.
export default function MediaCarousel({ items }: { items: CarouselItem[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  if (!items || items.length === 0) return null;

  function onScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    setIndex(Math.max(0, Math.min(items.length - 1, i)));
  }

  function go(i: number) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }

  const arrowClass =
    "hidden sm:flex absolute top-1/2 -translate-y-1/2 z-20 w-9 h-9 items-center justify-center rounded-full bg-black/55 hover:bg-black/75 text-white";

  return (
    <div className="relative">
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="flex overflow-x-auto snap-x snap-mandatory rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((it, i) => (
          <div key={i} className="snap-center shrink-0 w-full">
            {it.type === "video" ? (
              // Only the slide being looked at loads; the rest show their poster.
              <UploadedVideo url={it.url} active={i === index} />
            ) : (
              <div className="rounded-xl overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.url} alt="" className="w-full" />
              </div>
            )}
          </div>
        ))}
      </div>

      {items.length > 1 && (
        <>
          {index > 0 && (
            <button
              type="button"
              onClick={() => go(index - 1)}
              aria-label="Previous"
              className={`${arrowClass} left-2`}
            >
              <Arrow d="m14.5 6-6 6 6 6" />
            </button>
          )}
          {index < items.length - 1 && (
            <button
              type="button"
              onClick={() => go(index + 1)}
              aria-label="Next"
              className={`${arrowClass} right-2`}
            >
              <Arrow d="m9.5 6 6 6-6 6" />
            </button>
          )}

          <div className="fr-cnum">
            <StackIcon />
            <b>{index + 1} / {items.length}</b>
          </div>

          <div className="fr-dots">
            {items.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Go to item ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
