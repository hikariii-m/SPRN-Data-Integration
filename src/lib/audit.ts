// The audit vocabulary: what each action's `detail` must contain (checked on the
// server with Zod before any write), and how an entry reads on screen. `detail`
// holds codes and numbers only, so the same entry reads in English or Bahasa
// Malaysia (ticket 9) without any data change.

import { z } from "zod";
import { ACTOR_ROLES, AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, PREPARED_KINDS } from "@/db/schema";
import { en, type Dict } from "@/i18n/en";
import { AGENCIES, FLAG_ORDER } from "@/lib/flags";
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
  ALERT_APPROVED: z.strictObject({ kind: alertKind, prepared: z.array(z.enum(PREPARED_KINDS)).max(4).optional() }),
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

// ---------- How entries read on screen (in the chosen language) ----------

export type PreparedKind = (typeof PREPARED_KINDS)[number];

/** The sentence shown in the Detail column. Unknown or malformed detail shows a neutral line, never raw JSON. */
export function describeAudit(action: string, detail: unknown, t: Dict = en): string {
  if (!(AUDIT_ACTIONS as readonly string[]).includes(action)) return t.audit.unrecognised;
  const parsed = AUDIT_DETAIL[action as AuditAction].safeParse(detail);
  if (!parsed.success) return t.audit.unavailable;
  const d = parsed.data as Record<string, unknown>;
  const flag = (f: unknown) => t.flags[f as FlagStatus].label;
  const kind = () => t.audit.alertKind[d.kind as AlertKind];
  switch (action as AuditAction) {
    case "SYNC_COMPLETED":
      return t.audit.syncCompleted(d.from as string, d.to as string, d.flagChanges as number, d.alertsRaised as number);
    case "FLAG_CHANGED":
      return `${flag(d.from)} → ${flag(d.to)} (${d.quarter}).`;
    case "ALERT_RAISED":
      return t.audit.alertRaised(kind());
    case "REFERRAL_SUBMITTED":
      return t.audit.referred(t.agencies[d.agency as Agency].name);
    case "OVERRIDE_REQUESTED":
      return t.audit.overrideRequested(flag(d.proposedFlag), flag(d.engineFlag));
    case "ALERT_APPROVED": {
      const prepared = (d.prepared as PreparedKind[] | undefined) ?? [];
      return prepared.length ? t.audit.approvedPrepared(kind(), prepared.map((k) => t.prepared[k]).join(", ")) : t.audit.approved(kind());
    }
    case "ALERT_REJECTED":
      return t.audit.rejected(kind());
  }
}

const KL_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kuala_Lumpur",
  weekday: "short",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * "Tue 1 Sep 2026, 09:05" (or "Sel 1 Sep 2026, 09:05"), always in Malaysia time
 * whatever the server's zone. Day and month names come from the dictionary.
 */
export function formatAuditTime(at: Date, t: Dict = en): string {
  const p = Object.fromEntries(KL_PARTS.formatToParts(at).map((x) => [x.type, x.value]));
  const weekday = t.date.weekdays[en.date.weekdays.indexOf(p.weekday)] ?? p.weekday;
  const month = t.date.months[Number(p.month) - 1];
  return `${weekday} ${p.day} ${month} ${p.year}, ${p.hour}:${p.minute}`;
}
