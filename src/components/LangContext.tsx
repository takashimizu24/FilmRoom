"use client";

import { createContext, useContext } from "react";

export type Lang = "ja" | "en";

// The language chosen in the schedule app's profile panel (cookie ss-lang, read in the layout).
const LangContext = createContext<Lang>("ja");

export const LangProvider = LangContext.Provider;

/** tx(japanese, english): the one for the current language. */
export type Tx = <T>(ja: T, en: T) => T;
const pickJa: Tx = (ja) => ja;
const pickEn: Tx = (_ja, en) => en;

export function useTx(): Tx {
  return useContext(LangContext) === "en" ? pickEn : pickJa;
}
