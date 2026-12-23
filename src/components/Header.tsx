"use client";

import { useTx } from "@/components/LangContext";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useBoardFilter } from "./BoardFilterContext";
import { useUnreadNotifications } from "./useUnreadNotifications";
import FilterDrawer from "./FilterDrawer";
import { LOGO_VIEWBOX, LOGO_PATHS } from "@/lib/logo";

interface Team {
  id: string;
  name: string;
}

const PlusIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" className="block">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="block">
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

const BellIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="block">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
  </svg>
);

const MenuIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="block">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export default function Header() {
  const tx = useTx();
  const { data: session } = useSession();
  const pathname = usePathname();
  const { titleQuery, setTitleQuery } = useBoardFilter();
  const unread = useUnreadNotifications();
  const [teams, setTeams] = useState<Team[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false); // mobile: reveal title box

  useEffect(() => {
    if (!session) return;
    fetch("/api/teams")
      .then((res) => res.json())
      .then((data: Team[]) => {
        setTeams(data);
        const cookieId = document.cookie.match(/activeTeamId=([^;]+)/)?.[1];
        setActiveTeamId(cookieId && data.some((t) => t.id === cookieId) ? cookieId : data[0]?.id ?? null);
      });
  }, [session, pathname]);

  async function handleTeamChange(teamId: string) {
    setActiveTeamId(teamId);
    await fetch("/api/teams/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId }),
    });
    window.location.href = "/film/";
  }

  // The bar is fixed to the top of the screen (not sticky: on iPhone a sticky bar is pulled along when the page
  // is dragged past its ends). Its height, which grows when the phone search box opens, is kept in --frh for
  // the space left above the page.
  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--frh", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <>
      {/* A white bar in every theme: inside the schedule app it sits right under that app's own dark
          header, and a dark bar there read as one with it. Across the whole width, with the schedule
          site's side margins (16px, 32px from tablet width). */}
      <header ref={barRef} className="fr-header bg-white text-[#141414] fixed top-0 inset-x-0 z-50">
        <div className="px-4 sm:px-8 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/timeline" className="shrink-0 flex items-center" aria-label="FilmRoom home">
            <svg viewBox={LOGO_VIEWBOX} fill="currentColor" role="img" aria-label="FilmRoom" className="block h-4 sm:h-[18px] w-auto">
              {LOGO_PATHS.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          </Link>
          <nav className="flex items-center gap-2 min-w-0 flex-1 justify-end">
            {session ? (
              <>
                {/* Title search: inline box on desktop, magnifier-only on mobile
                    (tapping it reveals a full-width box below the header). */}
                {pathname === "/timeline" && (
                  <>
                    <div className="relative hidden sm:block flex-1 min-w-0 max-w-xs">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-black/45">
                        <SearchIcon />
                      </span>
                      <input
                        type="text"
                        value={titleQuery}
                        onChange={(e) => setTitleQuery(e.target.value)}
                        placeholder="Search titles"
                        aria-label="Search by title"
                        className="w-full h-9 pl-8 pr-2 bg-black/[0.04] border border-black/10 rounded-lg text-sm text-[#141414] placeholder-black/40 focus:ring-2 focus:ring-black/20 focus:border-transparent"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchOpen((o) => !o)}
                      aria-label="Search titles"
                      aria-expanded={searchOpen}
                      className={`sm:hidden inline-flex items-center justify-center h-9 w-9 rounded-lg transition shrink-0 ${
                        searchOpen || titleQuery
                          ? "bg-black/[0.07] text-black"
                          : "text-black/60 hover:text-black hover:bg-black/5"
                      }`}
                    >
                      <SearchIcon />
                    </button>
                  </>
                )}

                {/* Notifications. The header carries all of FilmRoom's navigation (the logo is home, ＋ posts). */}
                <Link
                  href="/notifications"
                  aria-label={tx("お知らせ", "Notifications")}
                  className={`inline-flex relative items-center justify-center h-9 w-9 rounded-lg transition shrink-0 ${
                    pathname === "/notifications"
                      ? "bg-black/[0.07] text-black"
                      : "text-black/60 hover:text-black hover:bg-black/5"
                  }`}
                >
                  <BellIcon />
                  {unread > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full fr-num bg-sky-500 text-white text-[11px] leading-4 text-center">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </Link>

                <Link
                  href="/posts/new"
                  aria-label="New Post"
                  className="bg-[#141414] text-white h-9 w-9 sm:w-auto sm:pl-2.5 sm:pr-3 fr-num rounded-lg text-[16px] hover:bg-black transition inline-flex items-center justify-center sm:justify-start gap-1.5 shrink-0"
                >
                  <PlusIcon />
                  <span className="hidden sm:inline relative -top-px">New Post</span>
                </Link>

                {/* The menu: group and tag filters, appearance, team, account. */}
                <button
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  aria-label={tx("メニュー", "Menu")}
                  aria-expanded={menuOpen}
                  className="shrink-0 inline-flex items-center justify-center h-9 w-9 rounded-lg text-black/60 hover:text-black hover:bg-black/5 transition"
                >
                  <MenuIcon />
                </button>
              </>
            ) : (
              <Link href="/login" className="text-sm text-black/60 hover:text-black transition">
                Log In
              </Link>
            )}
          </nav>
        </div>

        {/* Mobile: the title-search box drops in below the bar when toggled. */}
        {session && pathname === "/timeline" && searchOpen && (
          <div className="sm:hidden border-t border-black/10 px-4 pb-2 pt-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-black/45">
                <SearchIcon />
              </span>
              <input
                type="text"
                autoFocus
                value={titleQuery}
                onChange={(e) => setTitleQuery(e.target.value)}
                placeholder="Search titles"
                aria-label="Search by title"
                className="w-full h-10 pl-8 pr-9 bg-black/[0.04] border border-black/10 rounded-lg text-[#141414] placeholder-black/40 focus:ring-2 focus:ring-black/20 focus:border-transparent"
              />
              {titleQuery && (
                <button
                  type="button"
                  onClick={() => setTitleQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded text-black/45 hover:text-black text-lg leading-none"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        )}

      </header>
      <div aria-hidden="true" className="shrink-0" style={{ height: "var(--frh, 56px)" }} />

      {/* Outside the header: its backdrop-blur makes it a containing block, so a
          fixed drawer nested inside would be trapped in the 56px-tall bar. */}
      {session && (
        <FilterDrawer
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          teamId={activeTeamId}
          teams={teams}
          onTeamChange={handleTeamChange}
          user={session.user ?? undefined}
        />
      )}
    </>
  );
}
