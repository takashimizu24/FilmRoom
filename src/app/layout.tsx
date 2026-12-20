import type { Metadata, Viewport } from "next";
import { Geist, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import SessionProvider from "@/components/SessionProvider";
import { BoardFilterProvider } from "@/components/BoardFilterContext";
import Header from "@/components/Header";
import { LangProvider } from "@/components/LangContext";
import { auth } from "@/lib/auth";
import { serverLang } from "@/lib/lang";
import { themeInitScript } from "@/lib/theme";

// Rendered per request, never prebuilt: prebuilt pages go out with a year of shared caching, and the schedule app's
// CDN, which this is served through, then kept showing the previous version after a deploy.
export const dynamic = "force-dynamic";

const basePathScript = `(function(){var B="/film",f=window.fetch,P={};window.fetch=function(i,o){if(typeof i==="string"&&i.charAt(0)==="/"&&i.charAt(1)!=="/"&&i.indexOf(B+"/")!==0)i=B+i;if(typeof i==="string"&&(!o||(!o.body&&!o.signal&&(!o.method||o.method==="GET")))){var p=P[i];if(!p){p=P[i]=f.call(this,i,o);var d=function(){delete P[i]};p.then(d,d)}return p.then(function(r){return r.clone()})}return f.call(this,i,o)};try{if(window.self!==window.top)document.documentElement.setAttribute("data-embed","")}catch(e){document.documentElement.setAttribute("data-embed","")}})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Dates, labels and counts in Barlow Condensed, as in the schedule app's list.
const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-barlow", display: "swap" });

export const metadata: Metadata = {
  title: "FilmRoom",
  description: "Video analysis & team sharing",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FilmRoom",
  },
};

export const viewport: Viewport = {
  // Dark is the CSS default; the theme init script rewrites this tag when the
  // device is set to (or prefers) light.
  themeColor: "#08080a",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // who is signed in goes out with the page, so the browser need not ask before it can show anything
  const [lang, session] = await Promise.all([serverLang(), auth().catch(() => null)]);
  return (
    // The init script below sets `data-theme` on <html> before React hydrates,
    // so the attribute is expected to differ from the server-rendered markup.
    <html lang="en" data-lang={lang} className={`${geistSans.variable} ${barlow.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-[family-name:var(--font-geist-sans)]">
        {/* First thing in the body, so the chosen theme is in place before the
            page paints rather than flashing dark and then correcting. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* FilmRoom runs under /film (inside the schedule app): the app's many fetch("/api/…") calls get
            that prefix here rather than one by one. And inside the schedule app's frame, data-embed lets
            the layout make room for that app's own bottom menu. Identical GETs still on their way share one
            request (the header, the badge and the page each ask for /api/teams at once; every request costs
            a trip through the schedule app's server). Each caller gets its own copy of the response. */}
        <script dangerouslySetInnerHTML={{ __html: basePathScript }} />
        <LangProvider value={lang}>
          <SessionProvider session={session}>
            <BoardFilterProvider>
              <Header />
              <main className="flex-1 pb-10 sm:pb-0">{children}</main>
            </BoardFilterProvider>
          </SessionProvider>
        </LangProvider>
      </body>
    </html>
  );
}
