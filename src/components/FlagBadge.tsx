import { dict, type Lang } from "@/i18n";
import { FLAGS } from "@/lib/flags";
import type { FlagStatus } from "@/types/sprn";

export function FlagBadge({
  flag,
  lang,
  withCategory = false,
  size = "sm",
}: {
  flag: FlagStatus;
  lang: Lang;
  withCategory?: boolean;
  size?: "sm" | "md";
}) {
  const f = FLAGS[flag];
  const words = dict(lang).flags[flag];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full ${f.badge} ${
        size === "md" ? "px-3 py-1 text-[13px] font-semibold" : "px-2.5 py-[3px] text-xs font-semibold"
      }`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${f.dot}`} />
      {words.label}
      {withCategory && <span className="font-normal">· {words.category}</span>}
    </span>
  );
}
