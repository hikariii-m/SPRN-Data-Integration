// The Housing Manager's decision on an alert (ticket 7). One transaction:
//   1. a conditional update (only while the alert is still OPEN), so two
//      decisions at once cannot both win (DATABASE.md, two requests at once);
//   2. on approval, the prepared actions that fit the alert;
//   3. the audit entry.
// The caller passes the role it checked; only the Housing Manager may decide.

import { and, desc, eq, sql } from "drizzle-orm";
import { writeAudit } from "@/db/audit";
import type { Db } from "@/db/connect";
import type { PreparedKind } from "@/lib/audit";
import type { DecisionForm } from "@/lib/decisions";
import type { Role } from "@/lib/roles";
import type { FlagStatus } from "@/types/sprn";
import { flagSnapshots, managerAlerts, overrides, preparedActions } from "./schema";

type AlertKind = "RED_TRANSITION" | "ARREARS_ESCALATION" | "OVERRIDE_APPROVAL";

export type DecideResult =
  | { status: "decided"; decision: "APPROVED" | "REJECTED"; kind: AlertKind; prepared: PreparedKind[] }
  | { status: "not_found" }
  | { status: "already_decided"; decision: "APPROVED" | "REJECTED"; decidedAt: Date | null }
  | { status: "override_outdated" };

/** What approving an alert prepares (BRIEF; decision B for hardship). Overrides prepare nothing. */
export function preparedFor(kind: AlertKind, resultFlag: FlagStatus | null): PreparedKind[] {
  if (kind === "RED_TRANSITION") return ["REASSESSMENT_NOTICE", "TRANSITION_PLAN"];
  if (kind === "ARREARS_ESCALATION") return [resultFlag === "PURPLE" ? "RECOVERY_CASE" : "RESTRUCTURING_PLAN"];
  return [];
}

/**
 * `actor` is the role the server action checked. Only the Housing Manager may
 * decide; the database refuses any other decided_role as well.
 */
export async function decideAlert(db: Db, form: DecisionForm, actor: Role = "MANAGER"): Promise<DecideResult> {
  return db.transaction(async (tx) => {
    const [alert] = await tx
      .select({
        id: managerAlerts.id,
        kind: managerAlerts.kind,
        tenantId: managerAlerts.tenantId,
        quarter: managerAlerts.quarter,
        overrideId: managerAlerts.overrideId,
        status: managerAlerts.status,
        decidedAt: managerAlerts.decidedAt,
      })
      .from(managerAlerts)
      .where(eq(managerAlerts.id, form.alertId));
    if (!alert) return { status: "not_found" };
    // Already decided (e.g. a stale page): say so before any other check.
    if (alert.status !== "OPEN") return { status: "already_decided", decision: alert.status, decidedAt: alert.decidedAt };

    const approve = form.decision === "APPROVE";
    if (approve && alert.kind === "OVERRIDE_APPROVAL") {
      // Approve only while the override's result is still the tenant's latest (decision D).
      const [o] = await tx.select({ snapshotId: overrides.flagSnapshotId }).from(overrides).where(eq(overrides.id, alert.overrideId!));
      const [latest] = await tx
        .select({ id: flagSnapshots.id })
        .from(flagSnapshots)
        .where(eq(flagSnapshots.tenantId, alert.tenantId))
        .orderBy(desc(flagSnapshots.quarter))
        .limit(1);
      if (o?.snapshotId !== latest?.id) return { status: "override_outdated" };
    }

    const decision = approve ? ("APPROVED" as const) : ("REJECTED" as const);
    const updated = await tx
      .update(managerAlerts)
      .set({ status: decision, decidedRole: actor, decidedAt: sql`now()`, comment: form.comment || null })
      .where(and(eq(managerAlerts.id, alert.id), eq(managerAlerts.status, "OPEN")))
      .returning({ id: managerAlerts.id });
    if (updated.length === 0) {
      const [now] = await tx.select({ status: managerAlerts.status, decidedAt: managerAlerts.decidedAt }).from(managerAlerts).where(eq(managerAlerts.id, alert.id));
      return { status: "already_decided", decision: now.status as "APPROVED" | "REJECTED", decidedAt: now.decidedAt };
    }

    let prepared: PreparedKind[] = [];
    if (approve) {
      const [result] = await tx
        .select({ flag: flagSnapshots.flag })
        .from(flagSnapshots)
        .where(and(eq(flagSnapshots.tenantId, alert.tenantId), eq(flagSnapshots.quarter, alert.quarter)));
      prepared = preparedFor(alert.kind, result?.flag ?? null);
      if (prepared.length) await tx.insert(preparedActions).values(prepared.map((kind) => ({ alertId: alert.id, tenantId: alert.tenantId, kind })));
    }

    await writeAudit(
      tx,
      approve
        ? { action: "ALERT_APPROVED", actorRole: actor, tenantId: alert.tenantId, entityType: "manager_alerts", entityId: alert.id, detail: prepared.length ? { kind: alert.kind, prepared } : { kind: alert.kind } }
        : { action: "ALERT_REJECTED", actorRole: actor, tenantId: alert.tenantId, entityType: "manager_alerts", entityId: alert.id, detail: { kind: alert.kind } },
    );
    return { status: "decided", decision, kind: alert.kind, prepared };
  });
}
