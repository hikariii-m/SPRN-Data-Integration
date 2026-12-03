// The audit vocabulary: what each action's `detail` must contain (checked on the
// server with Zod before any write), and how an entry reads on screen. `detail`
// holds codes and numbers only, so the Bahasa Malaysia text in ticket 9 is a
// second set of strings here, not a data change.

import { z } from "zod";
import { ACTOR_ROLES, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from "@/db/schema";
import { AGENCIES, FLAGS, FLAG_ORDER } from "@/lib/flags";
import type { Agency, AlertKind, FlagStatus } from "@/types/sprn";

export type ActorRole = (typeof ACTOR_ROLES)[number];
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const quarter = z.string().regex(/^[0-9]{4}-Q[1-4]$/);
const flag = z.enum(FLAG_ORDER as [FlagStatus, ...FlagStatus[]]);
// Bounded so a count can never look like a 12-digit IC number to the database check.
const count = z.number().int().nonnegative().max(1_000_000);
const alertKind = z.enum(["RED_TRANSITION", "ARREARS_ESCALATION", "OVERRIDE_APPROVAL"] satisfies AlertKind[]);
const agency = z.enum(Object.keys(AGENCIES) as [Agency, ...Agency[]]);

/** Exactly the keys each action may carry; anything else (free text included) is refused. */
export const AUDIT_DETAIL = {
  SYNC_COMPLETED: z.strictObject({ from: quarter, to: quarter, flagChanges: count, alertsRaised: count }),
  FLAG_CHANGED: z.strictObject({ quarter, from: flag, to: flag }),
  ALERT_RAISED: z.strictObject({ kind: alertKind }),
  REFERRAL_SUBMITTED: z.strictObject({ agency }),
  OVERRIDE_REQUESTED: z.strictObject({ engineFlag: flag, proposedFlag: flag }),
  ALERT_APPROVED: z.strictObject({ kind: alertKind }),
  ALERT_REJECTED: z.strictObject({ kind: alertKind }),
} satisfies Record<AuditAction, z.ZodType>;

export type AuditDetail<A extends AuditAction> = z.infer<(typeof AUDIT_DETAIL)[A]>;

const auditBase = z.strictObject({
  action: z.enum(AUDIT_ACTIONS),
  detail: z.unknown(),
  actorRole: z.enum(ACTOR_ROLES),
  tenantId: z.uuid().nullable().default(null),
  entityType: z.enum(AUDIT_ENTITY_TYPES).nullable().default(null),
  entityId: z.uuid().nullable().default(null),
});

/**
 * Validates one entry before it is written: known action and actor, the exact
 * detail shape for that action, and entity type and id given together.
 * Throws a ZodError otherwise.
 */
export function parseAuditInput(input: AuditInput) {
  const base = auditBase.parse(input);
  if ((base.entityType === null) !== (base.entityId === null)) {
    throw new z.ZodError([{ code: "custom", path: ["entityId"], message: "entityType and entityId go together", input }]);
  }
  const detail = AUDIT_DETAIL[base.action].parse(base.detail) as Record<string, unknown>;
  return { ...base, detail };
}

/** One audit entry as the code writes it. There is no `at`: the database clock (`now()`) is the only clock. */
export type AuditInput = {
  [A in AuditAction]: {
    action: A;
    detail: AuditDetail<A>;
    actorRole: ActorRole;
    tenantId?: string | null;
    entityType?: (typeof AUDIT_ENTITY_TYPES)[number] | null;
    entityId?: string | null;
  };
}[AuditAction];

// ---------- How entries read on screen (English; BM arrives in ticket 9) ----------

export const ACTOR_LABEL: Record<ActorRole, string> = {
  OFFICER: "Officer",
  MANAGER: "Housing Manager",
  SYSTEM: "System",
};

const ALERT_LABEL: Record<AlertKind, string> = {
  RED_TRANSITION: "Red transition",
  ARREARS_ESCALATION: "Arrears escalation",
  OVERRIDE_APPROVAL: "Override",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The sentence shown in the Detail column. Unknown or malformed detail shows a neutral line, never raw JSON. */
export function describeAudit(action: string, detail: unknown): string {
  if (!(AUDIT_ACTIONS as readonly string[]).includes(action)) return "Unrecognised entry.";
  const parsed = AUDIT_DETAIL[action as AuditAction].safeParse(detail);
  if (!parsed.success) return "Entry details unavailable.";
  const d = parsed.data as Record<string, unknown>;
  switch (action as AuditAction) {
    case "SYNC_COMPLETED":
      return `Quarterly MyGDX sync ${d.from} → ${d.to}: ${plural(d.flagChanges as number, "flag change", "flag changes")}, ${plural(d.alertsRaised as number, "alert", "alerts")} raised.`;
    case "FLAG_CHANGED":
      return `${FLAGS[d.from as FlagStatus].label} → ${FLAGS[d.to as FlagStatus].label} (${d.quarter}).`;
    case "ALERT_RAISED":
      return `${ALERT_LABEL[d.kind as AlertKind]} sent to the Housing Manager.`;
    case "REFERRAL_SUBMITTED":
      return `Referred to ${AGENCIES[d.agency as Agency].name}.`;
    case "OVERRIDE_REQUESTED":
      return `Proposed ${FLAGS[d.proposedFlag as FlagStatus].label} over ${FLAGS[d.engineFlag as FlagStatus].label}. Awaiting Housing Manager.`;
    case "ALERT_APPROVED":
      return `${ALERT_LABEL[d.kind as AlertKind]} approved.`;
    case "ALERT_REJECTED":
      return `${ALERT_LABEL[d.kind as AlertKind]} rejected.`;
  }
}

const KL_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kuala_Lumpur",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "Tue 1 Sep 2026, 09:05", always in Malaysia time whatever the server's zone. */
export function formatAuditTime(at: Date): string {
  const p = Object.fromEntries(KL_PARTS.formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`;
}

// ---------- Merging stored and generated entries ----------

export interface AuditEvent {
  key: string;
  at: Date;
  actorRole: ActorRole;
  action: string;
  unitCode: string | null;
  detail: unknown;
}

/**
 * Newest first. Entries at the same moment keep their input order, generated
 * before stored (so a sync summary stays above its flag changes). With a unit
 * code, generated entries for other units are dropped; stored entries are
 * expected to be filtered by the query already.
 */
export function mergeAuditEvents(generated: AuditEvent[], stored: AuditEvent[], unitCode?: string): AuditEvent[] {
  const gen = unitCode ? generated.filter((e) => e.unitCode === unitCode) : generated;
  return [...gen, ...stored].sort((a, b) => b.at.getTime() - a.at.getTime());
}
