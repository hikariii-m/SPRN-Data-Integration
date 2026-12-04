import { setLangAction } from "@/app/lang/actions";
import { dict, type Lang } from "@/i18n";

// Bahasa Malaysia first, as on Malaysian government portals.
const OPTIONS: { lang: Lang; short: string }[] = [
  { lang: "ms", short: "BM" },
  { lang: "en", short: "EN" },
];

/** Header switch between Bahasa Malaysia and English. Plain buttons, so it works without scripts too. */
export function LangSwitch({ lang }: { lang: Lang }) {
  const t = dict(lang);
  return (
    <form action={setLangAction} role="group" aria-label={t.layout.language} className="flex rounded-md border border-white/20 p-0.5 text-sm">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="submit"
          name="lang"
          value={o.lang}
          lang={o.lang}
          aria-pressed={lang === o.lang}
          title={t.layout.languageNames[o.lang]}
          className={`h-8 min-w-10 rounded px-2 ${lang === o.lang ? "bg-white font-semibold text-navy" : "text-[#b9c7d3] hover:text-white"}`}
        >
          {o.short}
        </button>
      ))}
    </form>
  );
}
