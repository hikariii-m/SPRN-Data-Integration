import { preparedFor } from "@/lib/prepared";
import { PREPARED_LABEL } from "@/lib/audit";
import { FLAGS } from "@/lib/flags";
import type { FlagStatus, ManagerAlert } from "@/types/sprn";

/**
 * Ticket 8, decision C: a sync alert for a result now shown with another flag
 * (an approved override) can still be approved; the card says so plainly.
 */
export function overrideWarning(a: ManagerAlert, display: { flag: FlagStatus; overridden: boolean }, snap: { flag: FlagStatus }, latestQuarter: string) {
  // The displayed flag belongs to the latest result, so it only bears on alerts for that quarter.
  if (a.kind === "OVERRIDE_APPROVAL" || a.decision || !display.overridden || a.quarter !== latestQuarter) return undefined;
  const prepared = preparedFor(a.kind, snap.flag).map((k) => PREPARED_LABEL[k]).join(" and ");
  return `Displayed flag is ${FLAGS[display.flag].label} after an approved override (engine: ${FLAGS[snap.flag].label}).${prepared ? ` Approving still prepares the ${prepared}.` : ""}`;
}

