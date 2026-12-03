import "server-only";

// Server-side assembly: reads tenants, quarter inputs and stored flag snapshots
// (tickets 1 and 3) and the audit log (ticket 2) from the database. A quarter
// with inputs but no stored snapshot (Q4 until the sync, ticket 4) is computed
// here by the engine. Alerts and override requests are still derived in memory.
// Pages call these functions; the
// browser only receives the results.

import { cache } from "react";
import { CURRENT_QUARTER, LAST_SYNC_AT, LAST_SYNC_AT_ISO, PENDING_OVERRIDES } from "@/data/seed";
import { loadAuditLog } from "@/db/audit";
import { getDb } from "@/db/client";
import { loadTenantData } from "@/db/tenants";
import { ACTOR_LABEL, describeAudit, formatAuditTime, mergeAuditEvents, type ActorRole, type AuditEvent } from "@/lib/audit";
import { FLAGS, FLAG_ORDER, formatSen } from "@/lib/flags";
import { buildHistory } from "@/lib/history";
import type { AuditEntry, FlagStatus, ManagerAlert, TenantRecord } from "@/types/sprn";

/** One database read per request, shared by the layout and the page. */
export const getRecords = cache(async (): Promise<TenantRecord[]> => {
  const data = await loadTenantData(getDb());
  return data.map(({ profile, inputs, snapshots }) => {
    const history = buildHistory(profile.members, inputs, snapshots);
    if (history.length === 0) throw new Error(`No quarter data for unit ${profile.unit}`);
    return {
      tenant: profile,
      history,
      current: history[history.length - 1],
      previous: history.length > 1 ? history[history.length - 2] : null,
    };
  });
});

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

function arrearsRisingTwice(r: TenantRecord): boolean {
  const h = r.history;
  if (h.length < 3) return false;
  const [a, b, c] = h.slice(-3).map((s) => s.input.arrearsMonths);
  return b > a && c > b;
}

export async function getAlerts(): Promise<ManagerAlert[]> {
  const records = await getRecords();
  const byId = new Map(records.map((r) => [r.tenant.id, r]));
  const alerts: ManagerAlert[] = [];
  for (const r of records) {
    const prev = r.previous?.flag;
    const cur = r.current.flag;
    if (cur === "RED" && prev !== "RED") {
      alerts.push({
        id: `red-${r.tenant.id}`,
        tenantId: r.tenant.id,
        kind: "RED_TRANSITION",
        priority: "HIGH",
        createdAt: LAST_SYNC_AT,
        title: `${r.tenant.name} · ${r.tenant.unit}`,
        summary: `Over the limit ${r.current.quartersOverLimit} quarters in a row with no arrears. Sign-off needed for the 60-day notice.`,
        ifApproved: [
          "A 60-day reassessment notice is prepared for the tenant.",
          "A 6-month transition plan starts.",
          "A referral to PR1MA / KPKT Rent-to-Own is opened.",
        ],
      });
    }
    if (cur === "PURPLE" && (prev !== "PURPLE" || arrearsRisingTwice(r))) {
      alerts.push({
        id: `arr-${r.tenant.id}`,
        tenantId: r.tenant.id,
        kind: "ARREARS_ESCALATION",
        priority: "HIGH",
        createdAt: LAST_SYNC_AT,
        title: `${r.tenant.name} · ${r.tenant.unit}`,
        summary: `Purple: arrears now ${r.current.input.arrearsMonths} months (${formatSen(r.current.input.arrearsSen)}) while PCHI is above the limit.`,
        ifApproved: [
          "The verified ability-to-pay dossier goes to JPN Finance / Legal.",
          "A formal debt recovery notice is prepared.",
        ],
      });
    }
  }
  for (const o of PENDING_OVERRIDES) {
    const r = byId.get(o.tenantId);
    if (!r) continue;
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

/** The current-quarter sync entries, generated from the engine until ticket 4 writes them for real. */
async function generatedSyncEvents(): Promise<AuditEvent[]> {
  const at = new Date(LAST_SYNC_AT_ISO);
  const transitions = await getTransitions();
  const alerts = (await getAlerts()).filter((a) => a.kind !== "OVERRIDE_APPROVAL");
  const byId = new Map((await getRecords()).map((r) => [r.tenant.id, r.tenant.unit]));
  return [
    {
      key: "gen-sync",
      at,
      actorRole: "SYSTEM",
      action: "SYNC_COMPLETED",
      unitCode: null,
      detail: { from: "2026-Q3", to: CURRENT_QUARTER, flagChanges: transitions.length, alertsRaised: alerts.length },
    },
    ...transitions.map((t, i) => ({
      key: `gen-flag-${i}`,
      at,
      actorRole: "SYSTEM" as const,
      action: "FLAG_CHANGED",
      unitCode: t.record.tenant.unit,
      detail: { quarter: CURRENT_QUARTER, from: t.from, to: t.to },
    })),
    ...alerts.map((a) => ({
      key: `gen-alert-${a.id}`,
      at,
      actorRole: "SYSTEM" as const,
      action: "ALERT_RAISED",
      unitCode: byId.get(a.tenantId) ?? null,
      detail: { kind: a.kind },
    })),
  ];
}

function toEntry(e: AuditEvent): AuditEntry {
  return {
    id: e.key,
    at: formatAuditTime(e.at),
    actor: ACTOR_LABEL[e.actorRole] ?? e.actorRole,
    action: e.action,
    tenantId: e.unitCode?.toLowerCase(),
    detail: describeAudit(e.action, e.detail),
  };
}

/** Stored entries (database) and generated ones, merged newest first. */
async function auditEvents(unitCode?: string): Promise<AuditEvent[]> {
  const stored = (await loadAuditLog(getDb(), { unitCode })).map((r) => ({
    key: `db-${r.id}`,
    at: r.at,
    actorRole: r.actorRole as ActorRole,
    action: r.action,
    unitCode: r.unitCode,
    detail: r.detail,
  }));
  return mergeAuditEvents(await generatedSyncEvents(), stored, unitCode);
}

export async function getAuditLog(): Promise<AuditEntry[]> {
  return (await auditEvents()).map(toEntry);
}

export async function getAuditForTenant(id: string): Promise<AuditEntry[]> {
  if (!UNIT_ID.test(id)) return [];
  return (await auditEvents(id.toUpperCase())).map(toEntry);
}
