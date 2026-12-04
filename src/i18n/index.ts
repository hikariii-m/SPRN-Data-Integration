// The screen language (ticket 9). English by default; the header switch stores
// the choice in a cookie that the server reads. It is a viewing preference, not
// data, so switching writes no audit entry (decision E).

import { en, type Dict } from "@/i18n/en";
import { ms } from "@/i18n/ms";

export type { Dict } from "@/i18n/en";

export const LANGS = ["en", "ms"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_COOKIE = "sprn_lang";

/** The cookie holds only a language code; anything else means English. */
export function parseLang(value: string | undefined): Lang {
  return value === "ms" ? "ms" : "en";
}

export function dict(lang: Lang): Dict {
  return lang === "ms" ? ms : en;
}

/** "Mar 2019" (as stored for display) → "Mac 2019" in Bahasa Malaysia. Anything unexpected is shown as it is. */
export function localMonthYear(text: string, lang: Lang): string {
  const [mon, year] = text.split(" ");
  const i = en.date.months.indexOf(mon);
  return i < 0 || !year ? text : `${dict(lang).date.months[i]} ${year}`;
}
