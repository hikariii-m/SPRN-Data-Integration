// Saving and reading override requests (ticket 6). One transaction: the
// override, its Housing Manager alert and the audit entry. The engine's result
// is never touched.

import { and, desc, eq } from "drizzle-orm";
import { writeAudit } from "@/db/audit";
import type { Db } from "@/db/connect";
import { isUniqueViolation } from "@/db/sync";
import type { OverrideForm } from "@/lib/overrides";
import type { FlagStatus } from "@/types/sprn";
import { flagSnapshots, managerAlerts, overrides, tenants, units } from "./schema";

export type SubmitOverrideResult =
  | { status: "submitted"; overrideId: string; proposedFlag: FlagStatus; repeated: boolean }
  | { status: "not_found" }
  | { status: "flag_changed"; flag: FlagStatus | null }
  | { status: "already_pending" }
  | { status: "stale_form" };

export async function submitOverride(db: Db, form: OverrideForm): Promise<SubmitOverrideResult> {
  const existing = async () =>
    (
      await db
        .select({ id: overrides.id, proposedFlag: overrides.proposedFlag, unitCode: units.code })
        .from(overrides)
        .innerJoin(tenants, eq(overrides.tenantId, tenants.id))
        .innerJoin(units, eq(tenants.unitId, units.id))
        .where(eq(overrides.submitKey, form.submitKey))
    )[0];
  const repeat = (row: { id: string; proposedFlag: FlagStatus; unitCode: string }): SubmitOverrideResult =>
    row.unitCode === form.unitId.toUpperCase()
      ? { status: "submitted", overrideId: row.id, proposedFlag: row.proposedFlag, repeated: true }
      : { status: "stale_form" };
  const already = await existing();
  if (already) return repeat(already);

  try {
    return await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({ id: tenants.id })
        .from(tenants)
        .innerJoin(units, eq(tenants.unitId, units.id))
        .where(eq(units.code, form.unitId.toUpperCase()));
      if (!tenant) return { status: "not_found" };

      const [latest] = await tx
        .select({ id: flagSnapshots.id, flag: flagSnapshots.flag, quarter: flagSnapshots.quarter })
        .from(flagSnapshots)
        .where(eq(flagSnapshots.tenantId, tenant.id))
        .orderBy(desc(flagSnapshots.quarter))
        .limit(1);
      if (!latest || latest.flag !== form.flagShown) return { status: "flag_changed", flag: latest?.flag ?? null };

      const [saved] = await tx
        .insert(overrides)
        .values({
          tenantId: tenant.id,
          flagSnapshotId: latest.id,
          engineFlag: latest.flag,
          proposedFlag: form.proposedFlag,
          reason: form.reason,
          requestedByRole: "OFFICER",
          submitKey: form.submitKey,
        })
        .returning({ id: overrides.id });
      await tx.insert(managerAlerts).values({ tenantId: tenant.id, quarter: latest.quarter, kind: "OVERRIDE_APPROVAL", overrideId: saved.id });
      await writeAudit(tx, {
        action: "OVERRIDE_REQUESTED",
        actorRole: "OFFICER",
        tenantId: tenant.id,
        entityType: "overrides",
        entityId: saved.id,
        detail: { engineFlag: latest.flag, proposedFlag: form.proposedFlag },
      });
      return { status: "submitted", overrideId: saved.id, proposedFlag: form.proposedFlag, repeated: false };
    });
  } catch (err) {
    if (isUniqueViolation(err, "overrides_submit_key")) {
      const row = await existing();
      if (row) return repeat(row);
    }
    if (isUniqueViolation(err, "manager_alerts_one_open_override")) return { status: "already_pending" };
    throw err;
  }
}

export interface PendingOverride {
  id: string;
  engineFlag: FlagStatus;
  proposedFlag: FlagStatus;
  quarter: string;
  createdAt: Date;
}

/** The unit's pending override (its alert is still OPEN), if any: at most one, by database rule. */
export async function loadPendingOverride(db: Db, unitCode: string): Promise<PendingOverride | null> {
  const [row] = await db
    .select({
      id: overrides.id,
      engineFlag: overrides.engineFlag,
      proposedFlag: overrides.proposedFlag,
      quarter: flagSnapshots.quarter,
      createdAt: overrides.createdAt,
    })
    .from(overrides)
    .innerJoin(managerAlerts, and(eq(managerAlerts.overrideId, overrides.id), eq(managerAlerts.status, "OPEN")))
    .innerJoin(flagSnapshots, eq(overrides.flagSnapshotId, flagSnapshots.id))
    .innerJoin(tenants, eq(overrides.tenantId, tenants.id))
    .innerJoin(units, and(eq(tenants.unitId, units.id), eq(units.code, unitCode)));
  return row ?? null;
}
