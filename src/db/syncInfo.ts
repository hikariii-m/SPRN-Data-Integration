// Read-only views of sync runs and open Manager alerts, for the pages.

import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import type { Db } from "./connect";
import { managerAlerts, overrides, syncRuns, tenants, units } from "./schema";
import type { FlagStatus } from "@/types/sprn";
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
};

type AlertRow = { id: string; kind: StoredAlert["kind"]; quarter: string; unitCode: string; createdAt: Date; engineFlag: FlagStatus | null; proposedFlag: FlagStatus | null; reason: string | null };

const toStored = ({ engineFlag, proposedFlag, reason, ...rest }: AlertRow): StoredAlert => ({
  ...rest,
  override: engineFlag && proposedFlag && reason ? { engineFlag, proposedFlag, reason } : null,
});

/** Sync alerts raised for one quarter, whatever their status (for the Sync results page). */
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
  return (rows as AlertRow[]).map(toStored);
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
  return (rows as AlertRow[]).map(toStored);
}
