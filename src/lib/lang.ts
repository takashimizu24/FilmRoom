import { cookies } from "next/headers";

export const LANG_COOKIE = "ss-lang";

export async function serverLang(): Promise<"ja" | "en"> {
  return (await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : "ja";
}

/** For API messages: the Japanese or the English one, by the caller's cookie. */
export async function serverTx(ja: string, en: string) {
  return (await serverLang()) === "en" ? en : ja;
}
