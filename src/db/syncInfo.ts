// Read-only views of sync runs and open Manager alerts, for the pages.

import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { FlagStatus } from "@/types/sprn";
import type { Db } from "./connect";
import { managerAlerts, overrides, preparedActions, syncRuns, tenants, units } from "./schema";
import type { PreparedKind } from "@/lib/audit";
import { SCHEME } from "./sync";

export interface SyncInfo {
  latest: { quarter: string; finishedAt: Date } | null;
  previousQuarter: string | null;
}

/** The latest finished sync for the pilot scheme, and the quarter synced before it. */
export async function loadSyncInfo(db: Db): Promise<SyncInfo> {
  const runs = await db
    .select({ quarter: syncRuns.quarter, finishedAt: syncRuns.finishedAt })
    .from(syncRuns)
    .where(and(eq(syncRuns.scheme, SCHEME), isNotNull(syncRuns.finishedAt)))
    .orderBy(desc(syncRuns.quarter))
    .limit(2);
  return {
    latest: runs[0] ? { quarter: runs[0].quarter, finishedAt: runs[0].finishedAt! } : null,
    previousQuarter: runs[1]?.quarter ?? null,
  };
}

export interface StoredAlert {
  id: string;
  kind: "RED_TRANSITION" | "ARREARS_ESCALATION" | "OVERRIDE_APPROVAL";
  quarter: string;
  unitCode: string;
  createdAt: Date;
  /** Override alerts only. */
  override: { engineFlag: FlagStatus; proposedFlag: FlagStatus; reason: string } | null;
  /** Decided alerts only. */
  decision: { status: "APPROVED" | "REJECTED"; decidedAt: Date; comment: string | null; prepared: PreparedKind[] } | null;
}

const alertColumns = {
  id: managerAlerts.id,
  kind: managerAlerts.kind,
  quarter: managerAlerts.quarter,
  unitCode: units.code,
  createdAt: managerAlerts.createdAt,
  engineFlag: overrides.engineFlag,
  proposedFlag: overrides.proposedFlag,
  reason: overrides.reason,
  status: managerAlerts.status,
  decidedAt: managerAlerts.decidedAt,
  comment: managerAlerts.comment,
};

type AlertRow = {
  id: string; kind: StoredAlert["kind"]; quarter: string; unitCode: string; createdAt: Date;
  engineFlag: FlagStatus | null; proposedFlag: FlagStatus | null; reason: string | null;
  status: "OPEN" | "APPROVED" | "REJECTED"; decidedAt: Date | null; comment: string | null;
};

const toStored = (
  { engineFlag, proposedFlag, reason, status, decidedAt, comment, ...rest }: AlertRow,
  prepared: Map<string, PreparedKind[]> = new Map(),
): StoredAlert => ({
  ...rest,
  override: engineFlag && proposedFlag && reason ? { engineFlag, proposedFlag, reason } : null,
  decision: status !== "OPEN" && decidedAt ? { status, decidedAt, comment, prepared: prepared.get(rest.id) ?? [] } : null,
});

/** Alerts the sync raised for one quarter (not override alerts), whatever their status. */
export async function loadAlertsForQuarter(db: Db, quarter: string): Promise<StoredAlert[]> {
  const rows = await db
    .select(alertColumns)
    .from(managerAlerts)
    .innerJoin(tenants, eq(managerAlerts.tenantId, tenants.id))
    .innerJoin(units, eq(tenants.unitId, units.id))
    .leftJoin(overrides, eq(managerAlerts.overrideId, overrides.id))
    .where(and(eq(managerAlerts.quarter, quarter), ne(managerAlerts.kind, "OVERRIDE_APPROVAL")))
    .orderBy(asc(managerAlerts.kind), asc(units.code));
  return (rows as AlertRow[]).map((r) => toStored(r));
}

/** Decided alerts, most recently decided first, with what each approval prepared. */
export async function loadDecidedAlerts(db: Db, limit = 100): Promise<StoredAlert[]> {
  const rows = (await db
    .select(alertColumns)
    .from(managerAlerts)
    .innerJoin(tenants, eq(managerAlerts.tenantId, tenants.id))
    .innerJoin(units, eq(tenants.unitId, units.id))
    .leftJoin(overrides, eq(managerAlerts.overrideId, overrides.id))
    .where(ne(managerAlerts.status, "OPEN"))
    .orderBy(desc(managerAlerts.decidedAt))
    .limit(limit)) as AlertRow[];
  const prepared = new Map<string, PreparedKind[]>();
  if (rows.length) {
    const acts = await db
      .select({ alertId: preparedActions.alertId, kind: preparedActions.kind })
      .from(preparedActions)
      .where(inArray(preparedActions.alertId, rows.map((r) => r.id)))
      .orderBy(asc(preparedActions.createdAt), asc(preparedActions.kind));
    for (const a of acts) prepared.set(a.alertId, [...(prepared.get(a.alertId) ?? []), a.kind]);
  }
  return rows.map((r) => toStored(r, prepared));
}

/** Every open alert, newest first, with the override details for override alerts. */
export async function loadOpenAlerts(db: Db): Promise<StoredAlert[]> {
  const rows = await db
    .select(alertColumns)
    .from(managerAlerts)
    .innerJoin(tenants, eq(managerAlerts.tenantId, tenants.id))
    .innerJoin(units, eq(tenants.unitId, units.id))
    .leftJoin(overrides, eq(managerAlerts.overrideId, overrides.id))
    .where(eq(managerAlerts.status, "OPEN"))
    .orderBy(desc(managerAlerts.createdAt), asc(units.code));
  return (rows as AlertRow[]).map((r) => toStored(r));
}
