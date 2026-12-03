import type { PreparedKind } from "@/lib/audit";
import type { FlagStatus } from "@/types/sprn";

type AlertKind = "RED_TRANSITION" | "ARREARS_ESCALATION" | "OVERRIDE_APPROVAL";

/** What approving an alert prepares (BRIEF; decision B for hardship). Overrides prepare nothing. */
export function preparedFor(kind: AlertKind, resultFlag: FlagStatus | null): PreparedKind[] {
  if (kind === "RED_TRANSITION") return ["REASSESSMENT_NOTICE", "TRANSITION_PLAN"];
  if (kind === "ARREARS_ESCALATION") return [resultFlag === "PURPLE" ? "RECOVERY_CASE" : "RESTRUCTURING_PLAN"];
  return [];
}
