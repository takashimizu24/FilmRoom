import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import SessionProvider from "@/components/SessionProvider";
import { BoardFilterProvider } from "@/components/BoardFilterContext";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";
import { themeInitScript } from "@/lib/theme";

const basePathScript = `(function(){var B="/film",f=window.fetch;window.fetch=function(i,o){if(typeof i==="string"&&i.charAt(0)==="/"&&i.charAt(1)!=="/"&&i.indexOf(B+"/")!==0)i=B+i;return f.call(this,i,o)};try{if(window.self!==window.top)document.documentElement.setAttribute("data-embed","")}catch(e){document.documentElement.setAttribute("data-embed","")}})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The init script below sets `data-theme` on <html> before React hydrates,
    // so the attribute is expected to differ from the server-rendered markup.
    <html lang="en" className={`${geistSans.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-[family-name:var(--font-geist-sans)]">
        {/* First thing in the body, so the chosen theme is in place before the
            page paints rather than flashing dark and then correcting. */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        {/* FilmRoom runs under /film (inside the schedule app): the app's many fetch("/api/…") calls get
            that prefix here rather than one by one. And inside the schedule app's frame, data-embed lets
            the layout make room for that app's own bottom menu. */}
        <script dangerouslySetInnerHTML={{ __html: basePathScript }} />
        <SessionProvider>
          <BoardFilterProvider>
            <Header />
            {/* Extra bottom padding on phones so the floating BottomNav never covers content. */}
            <main className="flex-1 pb-28 sm:pb-0">{children}</main>
            <BottomNav />
          </BoardFilterProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
