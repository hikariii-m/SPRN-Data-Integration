import "server-only";

// Server-side assembly: reads tenants, stored flag snapshots, sync runs, Manager
// alerts and the audit log from the database. Pages show saved results only: a
// quarter appears once the Sync button has stored it (ticket 4). Override
// requests are still in memory until ticket 6.
// Pages call these functions; the
// browser only receives the results.

import { cache } from "react";
import { loadAuditLog, type AuditRow } from "@/db/audit";
import { loadPendingOverride, type PendingOverride } from "@/db/overrides";
import { loadReferrals, type StoredReferral } from "@/db/referrals";
import { loadAlertsForQuarter, loadDecidedAlerts, loadOpenAlerts, loadSyncInfo, type StoredAlert } from "@/db/syncInfo";
import { getDb } from "@/db/client";
import { describeError } from "@/db/connect";
import { loadTenantData } from "@/db/tenants";
import { en, type Dict } from "@/i18n/en";
import { describeAudit, formatAuditTime, type ActorRole } from "@/lib/audit";
import { FLAG_ORDER, formatSen } from "@/lib/flags";
import { buildHistory } from "@/lib/history";
import type { AuditEntry, FlagStatus, ManagerAlert, TenantRecord } from "@/types/sprn";

/**
 * Runs one database read for a page. If it fails, only the safe one-line
 * description is logged (code, constraint, message: never the query or its
 * values, which can hold tenant names), and the page gets a plain error with no
 * database error attached, so Next.js cannot log the values either (ticket 10).
 */
export async function safeRead<T>(label: string, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    console.error(`[read] ${label} failed:`, describeError(err));
    throw new Error(`Page data could not be read (${label}).`);
  }
}

/** One database read per request, shared by the layout and the page. Saved results only (decision A, ticket 4). */
export const getRecords = cache(async (): Promise<TenantRecord[]> => {
  const data = await safeRead("tenants", () => loadTenantData(getDb()));
  const records: TenantRecord[] = [];
  for (const { profile, inputs, snapshots, display } of data) {
    const stored = new Set(snapshots.map((s) => s.quarter));
    const history = buildHistory(profile.members, inputs.filter((i) => stored.has(i.quarter)), snapshots);
    if (history.length === 0) {
      console.warn(`[records] unit ${profile.unit} has no synced quarter yet; not shown`);
      continue;
    }
    const current = history.at(-1)!;
    records.push({
      tenant: profile,
      history,
      current,
      previous: history.length > 1 ? history.at(-2)! : null,
      display: display && display.quarter === current.quarter ? { flag: display.flag, overridden: display.overridden } : { flag: current.flag, overridden: false },
    });
  }
  return records;
});

/** The latest finished sync and the one before it, for page headings. */
export const getSyncInfo = cache(() => safeRead("sync info", () => loadSyncInfo(getDb())));

/** Routes are keyed on the unit code, lower-cased (e.g. ls2-a-03-07). */
const UNIT_ID = /^ls2-[a-z]-\d{2}-\d{2}$/;

export async function getRecord(id: string): Promise<TenantRecord | undefined> {
  if (!UNIT_ID.test(id)) return undefined;
  return (await getRecords()).find((r) => r.tenant.id === id);
}

/**
 * Tenants per flag. "displayed" counts the flag shown now (approved overrides
 * applied, as current_flags); "current" and "previous" count the engine's own
 * results, as the sync compares them.
 */
export function countByFlag(records: TenantRecord[], pick: "displayed" | "current" | "previous") {
  const counts = Object.fromEntries(FLAG_ORDER.map((f) => [f, 0])) as Record<FlagStatus, number>;
  for (const r of records) {
    const flag = pick === "displayed" ? r.display.flag : pick === "current" ? r.current.flag : r.previous?.flag;
    if (flag) counts[flag] += 1;
  }
  return counts;
}

/** Tenants whose flag changed in the latest sync. */
export async function getTransitions() {
  return (await getRecords())
    .filter((r) => r.previous && r.previous.flag !== r.current.flag)
    .map((r) => ({ record: r, from: r.previous!.flag, to: r.current.flag }));
}

function toAlert(row: StoredAlert, r: TenantRecord, t: Dict): ManagerAlert {
  // The alert describes the result of its own quarter (it may be older than the latest).
  const snap = r.history.find((h) => h.quarter === row.quarter) ?? r.current;
  const flag = (f: FlagStatus) => t.flags[f].label;
  const base = {
    id: row.id,
    decision: row.decision
      ? {
          status: row.decision.status,
          decidedAt: formatAuditTime(row.decision.decidedAt, t),
          comment: row.decision.comment,
          prepared: row.decision.prepared.map((k) => t.prepared[k]),
        }
      : undefined,
    tenantId: r.tenant.id,
    kind: row.kind,
    quarter: row.quarter,
    priority: "HIGH" as const,
    createdAt: formatAuditTime(row.createdAt, t),
    title: `${r.tenant.name} · ${r.tenant.unit}`,
  };
  if (row.kind === "OVERRIDE_APPROVAL" && row.override) {
    const { engineFlag, proposedFlag, reason } = row.override;
    return {
      ...base,
      priority: "MEDIUM",
      summary: t.alerts.overrideSummary(flag(proposedFlag), flag(engineFlag), row.quarter),
      ifApproved: t.alerts.overrideIf(flag(proposedFlag)),
      proposedFlag,
      officerReason: reason,
    };
  }
  if (row.kind === "RED_TRANSITION") {
    return { ...base, summary: t.alerts.redSummary(snap.quartersOverLimit, row.quarter), ifApproved: t.alerts.redIf };
  }
  const arrears = t.alerts.arrears(snap.input.arrearsMonths, formatSen(snap.input.arrearsSen));
  if (snap.flag === "PURPLE") {
    return { ...base, summary: t.alerts.purpleSummary(arrears), ifApproved: t.alerts.purpleIf };
  }
  return { ...base, summary: t.alerts.hardshipSummary(arrears), ifApproved: t.alerts.hardshipIf };
}

/** The alerts a given sync raised, whatever has happened to them since. */
export async function getSyncAlerts(quarter: string, t: Dict = en): Promise<ManagerAlert[]> {
  const byId = new Map((await getRecords()).map((r) => [r.tenant.id, r]));
  return (await safeRead("sync alerts", () => loadAlertsForQuarter(getDb(), quarter))).flatMap((row) => {
    const r = byId.get(row.unitCode.toLowerCase());
    return r ? [toAlert(row, r, t)] : [];
  });
}

/** Decided alerts, most recently decided first (the Manager centre's Decided tab). */
export async function getDecidedAlerts(t: Dict = en): Promise<ManagerAlert[]> {
  const byId = new Map((await getRecords()).map((r) => [r.tenant.id, r]));
  return (await safeRead("decided alerts", () => loadDecidedAlerts(getDb()))).flatMap((row) => {
    const r = byId.get(row.unitCode.toLowerCase());
    return r ? [toAlert(row, r, t)] : [];
  });
}

/** Open alerts. Cached per request: the layout and the dashboard ask for the same list (same `t`). */
export const getAlerts = cache(async (t: Dict = en): Promise<ManagerAlert[]> => {
  const records = await getRecords();
  const byId = new Map(records.map((r) => [r.tenant.id, r]));
  const alerts: ManagerAlert[] = [];
  for (const row of await safeRead("open alerts", () => loadOpenAlerts(getDb()))) {
    const r = byId.get(row.unitCode.toLowerCase());
    if (r) alerts.push(toAlert(row, r, t));
  }
  return alerts;
});

function toEntry(r: AuditRow, t: Dict): AuditEntry {
  return {
    id: `db-${r.id}`,
    at: formatAuditTime(r.at, t),
    actor: Object.hasOwn(t.roles, r.actorRole) ? t.roles[r.actorRole as ActorRole] : r.actorRole,
    action: r.action,
    tenantId: r.unitCode?.toLowerCase(),
    detail: describeAudit(r.action, r.detail, t),
  };
}

/** The tenant's pending override request, if any. */
export async function getPendingOverride(id: string): Promise<PendingOverride | null> {
  if (!UNIT_ID.test(id)) return null;
  return safeRead("pending override", () => loadPendingOverride(getDb(), id.toUpperCase()));
}

/** One tenant's referrals, newest first. */
export async function getReferrals(id: string): Promise<StoredReferral[]> {
  if (!UNIT_ID.test(id)) return [];
  return safeRead("referrals", () => loadReferrals(getDb(), id.toUpperCase()));
}

export async function getAuditLog(t: Dict = en): Promise<AuditEntry[]> {
  return (await safeRead("audit log", () => loadAuditLog(getDb()))).map((r) => toEntry(r, t));
}

export async function getAuditForTenant(id: string, t: Dict = en): Promise<AuditEntry[]> {
  if (!UNIT_ID.test(id)) return [];
  return (await safeRead("tenant audit log", () => loadAuditLog(getDb(), { unitCode: id.toUpperCase() }))).map((r) => toEntry(r, t));
}
