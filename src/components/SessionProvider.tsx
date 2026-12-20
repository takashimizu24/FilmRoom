"use client";

import { SessionProvider as NextAuthSessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { ReactNode } from "react";

export default function SessionProvider({ session, children }: { session: Session | null; children: ReactNode }) {
  return <NextAuthSessionProvider basePath="/film/api/auth" session={session ?? undefined}>{children}</NextAuthSessionProvider>;
}
