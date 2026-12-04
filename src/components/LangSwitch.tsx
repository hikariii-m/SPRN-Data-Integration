import { setLangAction } from "@/app/lang/actions";
import { dict, type Lang } from "@/i18n";

// Bahasa Malaysia first, as on Malaysian government portals.
const OPTIONS: { lang: Lang; short: string }[] = [
  { lang: "ms", short: "BM" },
  { lang: "en", short: "EN" },
];

/** Sidebar switch between Bahasa Malaysia and English. Plain buttons, so it works without scripts too. */
export function LangSwitch({ lang }: { lang: Lang }) {
  const t = dict(lang);
  return (
    <form action={setLangAction} role="group" aria-label={t.layout.language} className="flex rounded-[10px] border border-accent-border bg-white p-[3px] text-[13px]">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="submit"
          name="lang"
          value={o.lang}
          lang={o.lang}
          aria-pressed={lang === o.lang}
          title={t.layout.languageNames[o.lang]}
          className={`h-[34px] flex-1 rounded-lg px-2 ${lang === o.lang ? "bg-accent font-semibold text-white" : "text-muted hover:text-ink"}`}
        >
          {o.short}
        </button>
      ))}
    </form>
  );
}
