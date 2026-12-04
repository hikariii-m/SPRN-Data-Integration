// Reason codes (stored in flag_snapshots.reasons) → the sentences on screen, in
// the chosen language. The stored codes and numbers never change.

import { en, type Dict } from "@/i18n/en";
import { formatSen } from "@/lib/flags";
import type { Reason } from "@/types/sprn";

export function describeReason(r: Reason, t: Dict = en): string {
  const pchi = formatSen(r.pchiSen ?? 0);
  const m = t.common.months(r.arrearsMonths);
  const q = t.common.quarters(r.quartersOverLimit);
  switch (r.code) {
    case "ARREARS_OVER_LIMIT":
      return t.reasons.ARREARS_OVER_LIMIT(m, pchi);
    case "ALSO_MEETS_RED":
      return t.reasons.ALSO_MEETS_RED(q);
    case "ARREARS_AT_OR_UNDER_LIMIT":
      return t.reasons.ARREARS_AT_OR_UNDER_LIMIT(m, pchi);
    case "OVER_LIMIT_STREAK":
      return t.reasons.OVER_LIMIT_STREAK(q);
    case "OVER_LIMIT_FIRST":
      return t.reasons.OVER_LIMIT_FIRST(q);
    case "NEAR_LIMIT":
      return t.reasons.NEAR_LIMIT(pchi, r.bandPercent ?? 0);
    case "BELOW_LIMIT":
      return t.reasons.BELOW_LIMIT(pchi);
    default:
      return t.reasons.unavailable;
  }
}

export function describeReasons(reasons: unknown, t: Dict = en): string[] {
  if (!Array.isArray(reasons)) return [t.reasons.unavailable];
  return reasons.map((r) => (r && typeof r === "object" && "code" in r ? describeReason(r as Reason, t) : t.reasons.unavailable));
}
