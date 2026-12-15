"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useUnreadNotifications } from "./useUnreadNotifications";

// Icons come in a hairline outline and a solid variant: like Instagram's bar,
// the selected tab switches to the solid shape instead of changing colour.
const svg = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const HomeIcon = ({ solid = false }: { solid?: boolean }) =>
  solid ? (
    <svg {...svg} fill="currentColor" stroke="none">
      <path d="M11.3 2.6a1 1 0 0 1 1.4 0l8 7.4a1 1 0 0 1 .3.8V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.2a1 1 0 0 1 .3-.8z" />
    </svg>
  ) : (
    <svg {...svg} fill="none" stroke="currentColor" strokeWidth={1.9}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </svg>
  );

const TilesIcon = ({ solid = false }: { solid?: boolean }) =>
  solid ? (
    <svg {...svg} fill="currentColor" stroke="none">
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="2" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="13" y="13" width="8" height="8" rx="2" />
    </svg>
  ) : (
    <svg {...svg} fill="none" stroke="currentColor" strokeWidth={1.9}>
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="2" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="13" y="13" width="8" height="8" rx="2" />
    </svg>
  );

const BellIcon = ({ solid = false }: { solid?: boolean }) =>
  solid ? (
    <svg {...svg} fill="currentColor" stroke="none">
      <path d="M12 2a6 6 0 0 0-6 6c0 6-3 8.5-3 8.5a1 1 0 0 0 .8 1.5h16.4a1 1 0 0 0 .8-1.5S18 14 18 8a6 6 0 0 0-6-6z" />
      <path d="M10 20a2 2 0 0 0 4 0z" />
    </svg>
  ) : (
    <svg {...svg} fill="none" stroke="currentColor" strokeWidth={1.9}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  );

// The compose action keeps the same outlined square-with-plus in both states,
// matching how Instagram draws its create button.
const PlusIcon = ({ solid = false }: { solid?: boolean }) => (
  <svg {...svg} fill="none" stroke="currentColor" strokeWidth={solid ? 2.4 : 1.9}>
    <rect x="3" y="3" width="18" height="18" rx="5.5" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
);

// Whether focusing this element means the user is entering text — so pickers,
// dropdowns and checkboxes don't count, only fields that raise the keyboard.
function isTextEntry(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return ["text", "search", "url", "email", "tel", "number", "password"].includes(el.type);
  }
  return false;
}

// Bottom tab bar for phones — a familiar app-style nav. Hidden on ≥sm where the
// header already carries navigation. The お知らせ tab shows an unread dot.
export default function BottomNav() {
  const { status } = useSession();
  const pathname = usePathname();
  const unread = useUnreadNotifications();

  // While a text field has focus — writing a title, a caption, a tag — the bar
  // slides out of the way: on a phone it otherwise floats over the field's own
  // buttons, and the keyboard has already covered that corner of the screen.
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => setTyping(isTextEntry(e.target));
    // `relatedTarget` is whatever is gaining focus, so moving from one field
    // straight to the next never flashes the bar back in.
    const onFocusOut = (e: FocusEvent) => setTyping(isTextEntry(e.relatedTarget));
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // The selected-tab highlight is a single element that slides between tabs
  // rather than a background toggled per link. It's positioned by measuring the
  // active link — so it stays correct whatever the tab sizes are — and written
  // straight to the DOM, since this is layout syncing rather than render state.
  const listRef = useRef<HTMLUListElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (!el) {
      pill.style.opacity = "0"; // no tab matches this route (e.g. a post page)
      return;
    }
    // The first placement shouldn't animate in from the left edge; only moves
    // between tabs should slide.
    if (!placed.current) pill.style.transition = "none";
    pill.style.width = `${el.offsetWidth}px`;
    pill.style.height = `${el.offsetHeight}px`;
    pill.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`;
    pill.style.opacity = "1";
    if (!placed.current) {
      void pill.offsetWidth; // flush the jump, then hand control back to CSS
      pill.style.transition = "";
      placed.current = true;
    }
  }, [pathname, status]);

  // Only for logged-in app screens; keep it out of the auth pages.
  if (status !== "authenticated") return null;
  if (pathname === "/login" || pathname === "/register") return null;

  // Four tabs, in the order you'd use them: choose what to watch, then the
  // list, then what's new, then adding to it. Team settings isn't here — it
  // lives in the header menu, and a fifth tab would have meant narrowing all of
  // them to fit a phone.
  const tabs = [
    { href: "/", label: "グループ", Icon: TilesIcon, active: pathname === "/" },
    { href: "/timeline", label: "タイムライン", Icon: HomeIcon, active: pathname === "/timeline" },
    { href: "/notifications", label: "お知らせ", Icon: BellIcon, active: pathname === "/notifications", badge: unread },
    { href: "/posts/new", label: "投稿", Icon: PlusIcon, active: pathname === "/posts/new" },
  ];

  return (
    // A floating capsule of icons, Instagram-style: no labels, and the selected
    // tab is marked by a lighter pill behind a solid icon rather than by colour.
    // `pointer-events-none` on the wrapper keeps the gaps beside the bar tappable.
    <nav
      aria-hidden={typing}
      className={`fr-bottomnav sm:hidden fixed inset-x-0 z-50 flex justify-center pointer-events-none transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
        typing ? "translate-y-[160%] opacity-0" : "translate-y-0 opacity-100"
      }`}
      // Sit 24px above the safe area. With the bar's own 29px radius that puts
      // its corner curve at ~53px from the screen edge — near iPhone's ~55pt
      // display radius — so the capsule reads as concentric with the screen
      // instead of crowding the curve or the home indicator.
      style={{ bottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
    >
      <ul
        ref={listRef}
        className={`relative flex items-center gap-1 px-2 py-1.5 rounded-full liquid-glass ${
          typing ? "pointer-events-none" : "pointer-events-auto"
        }`}
      >
        {/* The highlight itself — a brighter lens inside the pane that slides to
            whichever tab is selected, easing with a slight overshoot so the
            movement reads as liquid rather than mechanical. */}
        <span
          ref={pillRef}
          aria-hidden
          className="absolute left-0 top-0 rounded-full bg-lift-3 opacity-0 transition-transform duration-300 motion-reduce:transition-none"
          style={{
            transitionTimingFunction: "cubic-bezier(0.34, 1.4, 0.64, 1)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(255,255,255,0.12), 0 1px 3px rgba(0,0,0,0.35)",
          }}
        />

        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-label={t.label}
              aria-current={t.active ? "page" : undefined}
              data-active={t.active ? "true" : undefined}
              // 71px per tab (was 56) widens the whole bar by 60px while keeping
              // the icons evenly spread; the sliding pill measures the tab, so it
              // follows automatically.
              className={`relative flex h-11 w-[71px] items-center justify-center rounded-full transition-[color,transform] duration-150 active:scale-90 motion-reduce:active:scale-100 ${
                t.active ? "text-neutral-100 " : "text-neutral-300 hover:text-neutral-100"
              }`}
            >
              <t.Icon solid={t.active} />
              {!!t.badge && t.badge > 0 && (
                <span className="absolute top-1.5 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-sky-500 text-white text-[10px] font-bold leading-4 text-center">
                  {t.badge > 9 ? "9+" : t.badge}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
