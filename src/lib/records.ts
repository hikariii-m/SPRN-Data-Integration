import "server-only";

// Server-side assembly: runs the flag engine over the seed data and derives
// alerts and the audit log. Pages call these functions; the browser only
// receives the results.

import { LAST_SYNC_AT, PAST_AUDIT, PENDING_OVERRIDES, TENANTS } from "@/data/seed";
import { FLAGS, FLAG_ORDER } from "@/lib/flags";
import { adjustedHouseholdSize, classifyHistory, vulnerabilityWeight } from "@/lib/statusEngine";
import type { AuditEntry, FlagStatus, ManagerAlert, TenantRecord } from "@/types/sprn";

function buildRecord(seed: (typeof TENANTS)[number]): TenantRecord {
  const adjustedSize = adjustedHouseholdSize(seed.members);
  const vuln = vulnerabilityWeight(seed.members, seed.ekasih);
  const history = classifyHistory(seed.quarters, adjustedSize, vuln);
  const current = history[history.length - 1];
  const previous = history.length > 1 ? history[history.length - 2] : null;
  return { seed, adjustedSize, vulnerabilityWeight: vuln, history, current, previous };
}

let cache: TenantRecord[] | null = null;

export function getRecords(): TenantRecord[] {
  if (!cache) cache = TENANTS.map(buildRecord);
  return cache;
}

export function getRecord(id: string): TenantRecord | undefined {
  return getRecords().find((r) => r.seed.id === id);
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
export function getTransitions() {
  return getRecords()
    .filter((r) => r.previous && r.previous.flag !== r.current.flag)
    .map((r) => ({ record: r, from: r.previous!.flag, to: r.current.flag }));
}

function arrearsRisingTwice(r: TenantRecord): boolean {
  const h = r.history;
  if (h.length < 3) return false;
  const [a, b, c] = h.slice(-3).map((s) => s.input.arrearsMonths);
  return b > a && c > b;
}

export function getAlerts(): ManagerAlert[] {
  const alerts: ManagerAlert[] = [];
  for (const r of getRecords()) {
    const prev = r.previous?.flag;
    const cur = r.current.flag;
    if (cur === "RED" && prev !== "RED") {
      alerts.push({
        id: `red-${r.seed.id}`,
        tenantId: r.seed.id,
        kind: "RED_TRANSITION",
        priority: "HIGH",
        createdAt: LAST_SYNC_AT,
        title: `${r.seed.name} · ${r.seed.unit}`,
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
        id: `arr-${r.seed.id}`,
        tenantId: r.seed.id,
        kind: "ARREARS_ESCALATION",
        priority: "HIGH",
        createdAt: LAST_SYNC_AT,
        title: `${r.seed.name} · ${r.seed.unit}`,
        summary: `Purple: arrears now ${r.current.input.arrearsMonths} months (RM ${r.current.input.arrearsRM}) while PCHI is above the limit.`,
        ifApproved: [
          "The verified ability-to-pay dossier goes to JPN Finance / Legal.",
          "A formal debt recovery notice is prepared.",
        ],
      });
    }
  }
  for (const o of PENDING_OVERRIDES) {
    const r = getRecord(o.tenantId);
    if (!r) continue;
    alerts.push({
      id: o.id,
      tenantId: o.tenantId,
      kind: "OVERRIDE_APPROVAL",
      priority: "MEDIUM",
      createdAt: o.createdAt,
      title: `${r.seed.name} · ${r.seed.unit}`,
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

/** Newest first. Current-quarter sync entries are generated from the engine. */
export function getAuditLog(): AuditEntry[] {
  const transitions = getTransitions();
  const alerts = getAlerts().filter((a) => a.kind !== "OVERRIDE_APPROVAL");
  const generated: AuditEntry[] = [
    {
      id: "a-sync-q4",
      at: LAST_SYNC_AT,
      actor: "System",
      action: "SYNC_COMPLETED",
      detail: `Quarterly MyGDX sync 2026-Q3 → 2026-Q4: ${transitions.length} flag changes, ${alerts.length} alerts raised.`,
    },
    ...transitions.map((t, i) => ({
      id: `a-flag-${i}`,
      at: LAST_SYNC_AT,
      actor: "System",
      action: "FLAG_CHANGED",
      tenantId: t.record.seed.id,
      detail: `${t.record.seed.unit}: ${FLAGS[t.from].label} → ${FLAGS[t.to].label}.`,
    })),
    ...alerts.map((a) => ({
      id: `a-alert-${a.id}`,
      at: LAST_SYNC_AT,
      actor: "System",
      action: "ALERT_RAISED",
      tenantId: a.tenantId,
      detail: `${a.kind === "RED_TRANSITION" ? "Red transition" : "Arrears escalation"}: ${a.title}.`,
    })),
  ];
  const past = [...PAST_AUDIT];
  const after = past.filter((e) => e.at.startsWith("Tue 1 Dec"));
  const before = past.filter((e) => !e.at.startsWith("Tue 1 Dec"));
  return [...after.reverse(), ...generated, ...before.reverse()];
}

export function getAuditForTenant(id: string): AuditEntry[] {
  return getAuditLog().filter((e) => e.tenantId === id);
}
