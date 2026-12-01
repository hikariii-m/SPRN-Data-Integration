import { FLAGS } from "@/lib/flags";
import type { FlagStatus } from "@/types/sprn";

export function FlagBadge({
  flag,
  withCategory = false,
  size = "sm",
}: {
  flag: FlagStatus;
  withCategory?: boolean;
  size?: "sm" | "md";
}) {
  const f = FLAGS[flag];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ${f.badge} ${
        size === "md" ? "px-3 py-1 text-[13px]" : "px-2.5 py-0.5 text-xs"
      }`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${f.dot}`} />
      {f.label}
      {withCategory && <span className="font-normal">· {f.category}</span>}
    </span>
  );
}
