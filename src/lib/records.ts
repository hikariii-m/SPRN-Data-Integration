import "server-only";

// Server-side assembly: reads tenants, stored flag snapshots, sync runs, Manager
// alerts and the audit log from the database. Pages show saved results only: a
// quarter appears once the Sync button has stored it (ticket 4). Override
// requests are still in memory until ticket 6.
// Pages call these functions; the
// browser only receives the results.

import { cache } from "react";
import { PENDING_OVERRIDES } from "@/data/seed";
import { loadAuditLog, type AuditRow } from "@/db/audit";
import { loadReferrals, type StoredReferral } from "@/db/referrals";
import { loadAlertsForQuarter, loadOpenAlerts, loadSyncInfo, type StoredAlert } from "@/db/syncInfo";
import { getDb } from "@/db/client";
import { loadTenantData } from "@/db/tenants";
import { ACTOR_LABEL, describeAudit, formatAuditTime, type ActorRole } from "@/lib/audit";
import { FLAGS, FLAG_ORDER, formatSen } from "@/lib/flags";
import { buildHistory } from "@/lib/history";
import type { AuditEntry, FlagStatus, ManagerAlert, TenantRecord } from "@/types/sprn";

/** One database read per request, shared by the layout and the page. Saved results only (decision A, ticket 4). */
export const getRecords = cache(async (): Promise<TenantRecord[]> => {
  const data = await loadTenantData(getDb());
  const records: TenantRecord[] = [];
  for (const { profile, inputs, snapshots } of data) {
    const stored = new Set(snapshots.map((s) => s.quarter));
    const history = buildHistory(profile.members, inputs.filter((i) => stored.has(i.quarter)), snapshots);
    if (history.length === 0) {
      console.warn(`[records] unit ${profile.unit} has no synced quarter yet; not shown`);
      continue;
    }
    records.push({ tenant: profile, history, current: history.at(-1)!, previous: history.length > 1 ? history.at(-2)! : null });
  }
  return records;
});

/** The latest finished sync and the one before it, for page headings. */
export const getSyncInfo = cache(() => loadSyncInfo(getDb()));

/** Routes are keyed on the unit code, lower-cased (e.g. ls2-a-03-07). */
const UNIT_ID = /^ls2-[a-z]-\d{2}-\d{2}$/;

export async function getRecord(id: string): Promise<TenantRecord | undefined> {
  if (!UNIT_ID.test(id)) return undefined;
  return (await getRecords()).find((r) => r.tenant.id === id);
}

export function countByFlag(records: TenantRecord[], pick: "current" | "previous") {
  const counts = Object.fromEntries(FLAG_ORDER.map((f) => [f, 0])) as Record<FlagStatus, number>;
  for (const r of records) {
    const snap = pick === "current" ? r.current : r.previous;
    if (snap) counts[snap.flag] += 1;
  }
  return counts;
}

/** Tenants whose flag changed in the latest sync. */
export async function getTransitions() {
  return (await getRecords())
    .filter((r) => r.previous && r.previous.flag !== r.current.flag)
    .map((r) => ({ record: r, from: r.previous!.flag, to: r.current.flag }));
}

function syncAlert(row: StoredAlert, r: TenantRecord): ManagerAlert {
  const base = {
    id: row.id,
    tenantId: r.tenant.id,
    kind: row.kind,
    quarter: row.quarter,
    priority: "HIGH" as const,
    createdAt: formatAuditTime(row.createdAt),
    title: `${r.tenant.name} · ${r.tenant.unit}`,
  };
  if (row.kind === "RED_TRANSITION") {
    return {
      ...base,
      summary: `Over the limit ${r.current.quartersOverLimit} quarters in a row with no arrears. Sign-off needed for the 60-day notice.`,
      ifApproved: [
        "A 60-day reassessment notice is prepared for the tenant.",
        "A 6-month transition plan starts.",
        "A referral to PR1MA / KPKT Rent-to-Own is opened.",
      ],
    };
  }
  const arrears = `${r.current.input.arrearsMonths} months (${formatSen(r.current.input.arrearsSen)})`;
  if (r.current.flag === "PURPLE") {
    return {
      ...base,
      summary: `Purple: arrears now ${arrears} while PCHI is above the limit.`,
      ifApproved: ["The verified ability-to-pay dossier goes to JPN Finance / Legal.", "A formal debt recovery notice is prepared."],
    };
  }
  return {
    ...base,
    summary: `Arrears rising two quarters running, now ${arrears}, while PCHI is at or below the limit: a hardship case.`,
    ifApproved: [
      "A recovery case is prepared for JPN Finance / Legal, marked as hardship.",
      "The welfare route (eKasih / JKM) stays the first response.",
    ],
  };
}

/** The alerts a given sync raised, whatever has happened to them since. */
export async function getSyncAlerts(quarter: string): Promise<ManagerAlert[]> {
  const byId = new Map((await getRecords()).map((r) => [r.tenant.id, r]));
  return (await loadAlertsForQuarter(getDb(), quarter)).flatMap((row) => {
    const r = byId.get(row.unitCode.toLowerCase());
    return r ? [syncAlert(row, r)] : [];
  });
}

export async function getAlerts(): Promise<ManagerAlert[]> {
  const records = await getRecords();
  const byId = new Map(records.map((r) => [r.tenant.id, r]));
  const alerts: ManagerAlert[] = [];
  for (const row of await loadOpenAlerts(getDb())) {
    const r = byId.get(row.unitCode.toLowerCase());
    if (r) alerts.push(syncAlert(row, r));
  }
  // Override requests stay in memory until ticket 6. One only makes sense once the
  // engine's flag differs from the proposal, i.e. after the Q4 sync.
  for (const o of PENDING_OVERRIDES) {
    const r = byId.get(o.tenantId);
    if (!r || r.current.flag === o.proposedFlag) continue;
    alerts.push({
      id: o.id,
      tenantId: o.tenantId,
      kind: "OVERRIDE_APPROVAL",
      priority: "MEDIUM",
      createdAt: o.createdAt,
      title: `${r.tenant.name} · ${r.tenant.unit}`,
      summary: `Officer proposes ${FLAGS[o.proposedFlag].label} over ${FLAGS[r.current.flag].label}.`,
      ifApproved: [
        `The displayed flag becomes ${FLAGS[o.proposedFlag].label}; the engine result stays on record.`,
        "The override is re-checked at the next quarterly sync.",
      ],
      proposedFlag: o.proposedFlag,
      officerReason: o.reason,
    });
  }
  return alerts;
}

function toEntry(r: AuditRow): AuditEntry {
  return {
    id: `db-${r.id}`,
    at: formatAuditTime(r.at),
    actor: ACTOR_LABEL[r.actorRole as ActorRole] ?? r.actorRole,
    action: r.action,
    tenantId: r.unitCode?.toLowerCase(),
    detail: describeAudit(r.action, r.detail),
  };
}

/** One tenant's referrals, newest first. */
export async function getReferrals(id: string): Promise<StoredReferral[]> {
  if (!UNIT_ID.test(id)) return [];
  return loadReferrals(getDb(), id.toUpperCase());
}

export async function getAuditLog(): Promise<AuditEntry[]> {
  return (await loadAuditLog(getDb())).map(toEntry);
}

export async function getAuditForTenant(id: string): Promise<AuditEntry[]> {
  if (!UNIT_ID.test(id)) return [];
  return (await loadAuditLog(getDb(), { unitCode: id.toUpperCase() })).map(toEntry);
}
