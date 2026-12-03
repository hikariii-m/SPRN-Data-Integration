// Read-only views of sync runs and open Manager alerts, for the pages.

import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "./connect";
import { managerAlerts, syncRuns, tenants, units } from "./schema";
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
  kind: "RED_TRANSITION" | "ARREARS_ESCALATION";
  quarter: string;
  unitCode: string;
  createdAt: Date;
}

/** Sync alerts raised for one quarter, whatever their status (for the Sync results page). */
export async function loadAlertsForQuarter(db: Db, quarter: string): Promise<StoredAlert[]> {
  const rows = await db
    .select({ id: managerAlerts.id, kind: managerAlerts.kind, quarter: managerAlerts.quarter, unitCode: units.code, createdAt: managerAlerts.createdAt })
    .from(managerAlerts)
    .innerJoin(tenants, eq(managerAlerts.tenantId, tenants.id))
    .innerJoin(units, eq(tenants.unitId, units.id))
    .where(eq(managerAlerts.quarter, quarter))
    .orderBy(asc(managerAlerts.kind), asc(units.code));
  return rows as StoredAlert[];
}

export async function loadOpenAlerts(db: Db): Promise<StoredAlert[]> {
  const rows = await db
    .select({ id: managerAlerts.id, kind: managerAlerts.kind, quarter: managerAlerts.quarter, unitCode: units.code, createdAt: managerAlerts.createdAt })
    .from(managerAlerts)
    .innerJoin(tenants, eq(managerAlerts.tenantId, tenants.id))
    .innerJoin(units, eq(tenants.unitId, units.id))
    .where(eq(managerAlerts.status, "OPEN"))
    .orderBy(desc(managerAlerts.createdAt), asc(units.code));
  return rows as StoredAlert[];
}
