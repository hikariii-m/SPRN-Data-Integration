// Reason codes (stored in flag_snapshots.reasons) → the sentences on screen.
// English now; ticket 9 adds the Bahasa Malaysia set beside it.

import { formatSen } from "@/lib/flags";
import type { Reason } from "@/types/sprn";

const months = (n = 0) => `${n} month${n === 1 ? "" : "s"}`;
const quarters = (n = 0) => `${n} quarter${n === 1 ? "" : "s"}`;

export function describeReason(r: Reason): string {
  const pchi = formatSen(r.pchiSen ?? 0);
  switch (r.code) {
    case "ARREARS_OVER_LIMIT":
      return `In arrears for ${months(r.arrearsMonths)} while PCHI ${pchi} is above the limit: ability to pay is established.`;
    case "ALSO_MEETS_RED":
      return `Also meets Red criteria: over the limit ${quarters(r.quartersOverLimit)} in a row.`;
    case "ARREARS_AT_OR_UNDER_LIMIT":
      return `In arrears for ${months(r.arrearsMonths)} while PCHI ${pchi} is at or below the limit: reads as inability to pay.`;
    case "OVER_LIMIT_STREAK":
      return `PCHI above the limit for ${quarters(r.quartersOverLimit)} in a row, with no arrears.`;
    case "OVER_LIMIT_FIRST":
      return `PCHI above the limit for ${quarters(r.quartersOverLimit)} so far: monitor before reassessment.`;
    case "NEAR_LIMIT":
      return `PCHI ${pchi} is within ±${r.bandPercent ?? 0}% of the limit: boundary case to monitor.`;
    case "BELOW_LIMIT":
      return `PCHI ${pchi} is below the limit and rent is up to date.`;
    default:
      return "Reason unavailable.";
  }
}

export function describeReasons(reasons: unknown): string[] {
  if (!Array.isArray(reasons)) return ["Reason unavailable."];
  return reasons.map((r) => (r && typeof r === "object" && "code" in r ? describeReason(r as Reason) : "Reason unavailable."));
}
