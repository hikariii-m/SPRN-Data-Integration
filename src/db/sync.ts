// The quarterly sync (ticket 4). One transaction, as the app role:
//   1. claim the quarter: insert the sync_runs row (unique per scheme and quarter,
//      so a double click or a second officer is refused here);
//   2. compute every tenant's flag for that quarter from the stored agency inputs;
//   3. store the snapshots, the Manager alerts and the audit entries;
//   4. fill in finished_at.
// If anything fails, nothing is saved. The quarter is chosen here, never by the browser.

import { and, count, eq, gt, max, min, sql } from "drizzle-orm";
import { writeAudit } from "@/db/audit";
import type { Db } from "@/db/connect";
import { snapshotRow } from "@/db/seed";
import { loadTenantData } from "@/db/tenants";
import { classifyQuarter, DEFAULT_CONFIG, nextQuarter, streakBefore, type EngineConfig } from "@/lib/statusEngine";
import type { QuarterInput, SnapshotValues } from "@/types/sprn";
import { flagSnapshots, managerAlerts, quarterInputs, syncRuns, tenants } from "./schema";

export const SCHEME = "LS2";

export type SyncResult =
  | { status: "synced"; syncRunId: string; quarter: string; previousQuarter: string | null; flagChanges: number; alertsRaised: number }
  | { status: "already_synced"; quarter: string; finishedAt: Date | null }
  | { status: "nothing_to_sync"; lastQuarter: string | null; lastFinishedAt: Date | null }
  | { status: "incomplete"; quarter: string; missing: number };

type AlertKind = "RED_TRANSITION" | "ARREARS_ESCALATION";

/** Which alerts a new result raises (BRIEF: Red transitions; arrears escalations = newly Purple, or arrears rising two quarters running). */
export function alertsFor(
  now: SnapshotValues,
  previous: SnapshotValues | undefined,
  arrearsLastThree: number[] | null,
): AlertKind[] {
  const kinds: AlertKind[] = [];
  if (now.flag === "RED" && previous?.flag !== "RED") kinds.push("RED_TRANSITION");
  const newlyPurple = now.flag === "PURPLE" && previous?.flag !== "PURPLE";
  const risingTwice = arrearsLastThree !== null && arrearsLastThree[1] > arrearsLastThree[0] && arrearsLastThree[2] > arrearsLastThree[1];
  if (newlyPurple || risingTwice) kinds.push("ARREARS_ESCALATION");
  return kinds;
}

/** The arrears months for the quarter and the two before it, if all three are stored and consecutive. */
function lastThreeArrears(inputs: QuarterInput[], quarter: string): number[] | null {
  const i = inputs.findIndex((x) => x.quarter === quarter);
  if (i < 2) return null;
  const three = inputs.slice(i - 2, i + 1);
  const consecutive = nextQuarter(three[0].quarter) === three[1].quarter && nextQuarter(three[1].quarter) === three[2].quarter;
  return consecutive ? three.map((x) => x.arrearsMonths) : null;
}

/** Postgres unique violation on a given constraint, however the driver wraps it. */
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const x = e as { code?: string; constraint?: string; message?: string };
    if (x.code === "23505" && (x.constraint === constraint || x.message?.includes(constraint))) return true;
  }
  return false;
}

/**
 * `opts.quarter` exists only so tests can replay a lost race (two syncs that
 * both chose the same quarter). The server action never passes it.
 */
export async function runSync(db: Db, cfg: EngineConfig = DEFAULT_CONFIG, opts: { quarter?: string } = {}): Promise<SyncResult> {
  let claimed: string | null = null;
  try {
    return await db.transaction(async (tx) => {
      const [{ latest }] = await tx.select({ latest: max(syncRuns.quarter) }).from(syncRuns).where(eq(syncRuns.scheme, SCHEME));
      const last = opts.quarter ? null : latest;
      const [{ next: found }] = await tx
        .select({ next: min(quarterInputs.quarter) })
        .from(quarterInputs)
        .where(last ? gt(quarterInputs.quarter, last) : sql`true`);
      const next = opts.quarter ?? found;
      if (!next) {
        const [lastRun] = last
          ? await tx.select({ finishedAt: syncRuns.finishedAt }).from(syncRuns).where(and(eq(syncRuns.scheme, SCHEME), eq(syncRuns.quarter, last)))
          : [];
        return { status: "nothing_to_sync", lastQuarter: last ?? null, lastFinishedAt: lastRun?.finishedAt ?? null };
      }

      // Every tenant needs agency data for the quarter, or the sync is refused.
      const [{ total }] = await tx.select({ total: count() }).from(tenants);
      const [{ have }] = await tx.select({ have: count() }).from(quarterInputs).where(eq(quarterInputs.quarter, next));
      if (have < total) return { status: "incomplete", quarter: next, missing: total - have };

      claimed = next;
      const [run] = await tx.insert(syncRuns).values({ scheme: SCHEME, quarter: next, runByRole: "OFFICER" }).returning({ id: syncRuns.id });

      const data = await loadTenantData(tx);
      let flagChanges = 0;
      let alertsRaised = 0;
      for (const t of data) {
        const input = t.inputs.find((i) => i.quarter === next)!;
        const previous = t.snapshots.at(-1);
        const snap = classifyQuarter(input, t.profile.members, streakBefore(next, previous), cfg);
        const [stored] = await tx.insert(flagSnapshots).values(snapshotRow(snap, t.dbId, run.id)).returning({ id: flagSnapshots.id });

        if (previous && previous.flag !== snap.flag) {
          flagChanges += 1;
          await writeAudit(tx, {
            action: "FLAG_CHANGED",
            actorRole: "SYSTEM",
            tenantId: t.dbId,
            entityType: "flag_snapshots",
            entityId: stored.id,
            detail: { quarter: next, from: previous.flag, to: snap.flag },
          });
        }

        for (const kind of alertsFor(snap, previous, lastThreeArrears(t.inputs, next))) {
          const inserted = await tx
            .insert(managerAlerts)
            .values({ tenantId: t.dbId, quarter: next, kind })
            .onConflictDoNothing()
            .returning({ id: managerAlerts.id });
          if (inserted.length === 0) continue;
          alertsRaised += 1;
          await writeAudit(tx, {
            action: "ALERT_RAISED",
            actorRole: "SYSTEM",
            tenantId: t.dbId,
            entityType: "manager_alerts",
            entityId: inserted[0].id,
            detail: { kind },
          });
        }
      }

      // Written last, so it sits above its flag changes on the audit page (same time, higher id).
      const previousQuarter = last ?? null;
      await writeAudit(tx, {
        action: "SYNC_COMPLETED",
        actorRole: "SYSTEM",
        entityType: "sync_runs",
        entityId: run.id,
        detail: { from: previousQuarter ?? next, to: next, flagChanges, alertsRaised },
      });
      await tx.update(syncRuns).set({ finishedAt: sql`clock_timestamp()` }).where(eq(syncRuns.id, run.id));

      return { status: "synced", syncRunId: run.id, quarter: next, previousQuarter, flagChanges, alertsRaised };
    });
  } catch (err) {
    // Someone else claimed the same quarter first: their sync stands, ours saved nothing.
    if (claimed && isUniqueViolation(err, "sync_runs_scheme_quarter")) {
      const [other] = await db
        .select({ finishedAt: syncRuns.finishedAt })
        .from(syncRuns)
        .where(and(eq(syncRuns.scheme, SCHEME), eq(syncRuns.quarter, claimed)));
      return { status: "already_synced", quarter: claimed, finishedAt: other?.finishedAt ?? null };
    }
    throw err;
  }
}
