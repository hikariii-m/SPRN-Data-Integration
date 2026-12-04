import { en, type Dict } from "@/i18n/en";
import { preparedFor } from "@/lib/prepared";
import type { FlagStatus, ManagerAlert } from "@/types/sprn";

/**
 * Ticket 8, decision C: a sync alert for a result now shown with another flag
 * (an approved override) can still be approved; the card says so plainly.
 */
export function overrideWarning(
  a: ManagerAlert,
  display: { flag: FlagStatus; overridden: boolean },
  snap: { flag: FlagStatus },
  latestQuarter: string,
  t: Dict = en,
) {
  // The displayed flag belongs to the latest result, so it only bears on alerts for that quarter.
  if (a.kind === "OVERRIDE_APPROVAL" || a.decision || !display.overridden || a.quarter !== latestQuarter) return undefined;
  const prepared = preparedFor(a.kind, snap.flag).map((k) => t.prepared[k]).join(t.alerts.and);
  return t.alerts.overrideWarning(t.flags[display.flag].label, t.flags[snap.flag].label, prepared);
}
