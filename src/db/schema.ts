// Drizzle schema (DATABASE.md). Ticket 1: units, tenants, household_members.
// Changes go through generated migrations only: `npm run db:generate` (house rule 8).
// Money is integer sen; ⛔ rules from DATABASE.md are enforced as constraints here.

import { sql } from "drizzle-orm";
import { AGENCIES } from "@/lib/flags";
import type { Agency } from "@/types/sprn";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const units = pgTable(
  "units",
  {
    id: id(),
    code: text("code").notNull().unique(),
    scheme: text("scheme").notNull().default("LS2"),
    block: text("block").notNull(),
    floor: integer("floor").notNull(),
    monthlyRentSen: integer("monthly_rent_sen").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("units_monthly_rent_sen_positive", sql`${t.monthlyRentSen} > 0`)],
);

export const tenants = pgTable(
  "tenants",
  {
    id: id(),
    unitId: uuid("unit_id")
      .notNull()
      .unique()
      .references(() => units.id),
    name: text("name").notNull(),
    icRef: text("ic_ref").notNull(),
    leaseStart: date("lease_start", { mode: "string" }).notNull(),
    declaredIncomeSen: integer("declared_income_sen").notNull(),
    declaredHouseholdSize: integer("declared_household_size").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Masked, made-up references only (house rule 6). Dropped deliberately if real data is ever approved.
    check("tenants_ic_ref_synthetic", sql`${t.icRef} ~ '^SYN-[0-9]{4}-x{4}$'`),
    check("tenants_declared_income_sen_nonneg", sql`${t.declaredIncomeSen} >= 0`),
    check("tenants_declared_household_size_min", sql`${t.declaredHouseholdSize} >= 1`),
  ],
);

export const MEMBER_ROLES = ["HEAD", "SPOUSE", "ADULT", "CHILD"] as const;

export const householdMembers = pgTable(
  "household_members",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    birthYear: integer("birth_year").notNull(),
    oku: boolean("oku").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    check("household_members_role", sql`${t.role} IN ('HEAD', 'SPOUSE', 'ADULT', 'CHILD')`),
    check("household_members_birth_year", sql`${t.birthYear} BETWEEN 1900 AND 2100`),
    // Exactly one HEAD per tenant: at most one here; the seed and sync always write one.
    uniqueIndex("household_members_one_head").on(t.tenantId).where(sql`${t.role} = 'HEAD'`),
    index("household_members_tenant_id").on(t.tenantId),
  ],
);

// Ticket 3: agency inputs per quarter, sync runs and the engine's snapshots.
// None of these is ever edited: the app role may only INSERT and SELECT.

const QUARTER_RE = "^[0-9]{4}-Q[1-4]$";
export const EKASIH = ["NONE", "MISKIN", "MISKIN_TEGAR"] as const;
export const FLAGS_LIST = ["GREEN", "YELLOW", "AMBER", "PURPLE", "RED"] as const;

export const quarterInputs = pgTable(
  "quarter_inputs",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    quarter: text("quarter").notNull(),
    incomeSen: integer("income_sen").notNull(),
    ekasih: text("ekasih", { enum: EKASIH }).notNull(),
    arrearsSen: integer("arrears_sen").notNull(),
    arrearsMonths: integer("arrears_months").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("quarter_inputs_quarter", sql`${t.quarter} ~ ${sql.raw(`'${QUARTER_RE}'`)}`),
    check("quarter_inputs_ekasih", sql`${t.ekasih} IN ('NONE', 'MISKIN', 'MISKIN_TEGAR')`),
    check("quarter_inputs_amounts_nonneg", sql`${t.incomeSen} >= 0 AND ${t.arrearsSen} >= 0 AND ${t.arrearsMonths} >= 0`),
    unique("quarter_inputs_tenant_quarter").on(t.tenantId, t.quarter),
    index("quarter_inputs_quarter").on(t.quarter),
  ],
);

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: id(),
    scheme: text("scheme").notNull().default("LS2"),
    quarter: text("quarter").notNull(),
    runByRole: text("run_by_role").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("sync_runs_quarter", sql`${t.quarter} ~ ${sql.raw(`'${QUARTER_RE}'`)}`),
    check("sync_runs_run_by_officer", sql`${t.runByRole} = 'OFFICER'`),
    check("sync_runs_finished_after_start", sql`${t.finishedAt} IS NULL OR ${t.finishedAt} >= ${t.startedAt}`),
    // The same quarter cannot be synced twice (book 3.4).
    unique("sync_runs_scheme_quarter").on(t.scheme, t.quarter),
    // Lets a snapshot's (sync_run_id, quarter) point here, so a snapshot's quarter always matches its run.
    unique("sync_runs_id_quarter").on(t.id, t.quarter),
  ],
);

export const flagSnapshots = pgTable(
  "flag_snapshots",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    quarter: text("quarter").notNull(),
    syncRunId: uuid("sync_run_id").notNull(),
    // Inputs used
    incomeSen: integer("income_sen").notNull(),
    adjustedSizeTenths: integer("adjusted_size_tenths").notNull(),
    vulnerabilityTenths: integer("vulnerability_tenths").notNull(),
    arrearsMonths: integer("arrears_months").notNull(),
    adults: integer("adults").notNull(),
    children: integer("children").notNull(),
    okuMembers: integer("oku_members").notNull(),
    // Rule used
    limitSen: integer("limit_sen").notNull(),
    configVersion: text("config_version").notNull(),
    // Result
    pchiSen: integer("pchi_sen").notNull(),
    quartersOverLimit: integer("quarters_over_limit").notNull(),
    flag: text("flag", { enum: FLAGS_LIST }).notNull(),
    reasons: jsonb("reasons").$type<unknown[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "flag_snapshots_sync_run_quarter_fk", columns: [t.syncRunId, t.quarter], foreignColumns: [syncRuns.id, syncRuns.quarter] }),
    // A snapshot only exists for a quarter whose agency inputs are stored.
    foreignKey({ name: "flag_snapshots_input_fk", columns: [t.tenantId, t.quarter], foreignColumns: [quarterInputs.tenantId, quarterInputs.quarter] }),
    check("flag_snapshots_quarter", sql`${t.quarter} ~ ${sql.raw(`'${QUARTER_RE}'`)}`),
    check("flag_snapshots_flag", sql`${t.flag} IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED')`),
    check(
      "flag_snapshots_numbers",
      sql`${t.incomeSen} >= 0 AND ${t.adjustedSizeTenths} > 0 AND ${t.vulnerabilityTenths} >= 0 AND ${t.arrearsMonths} >= 0
        AND ${t.adults} >= 1 AND ${t.children} >= 0 AND ${t.okuMembers} >= 0 AND ${t.limitSen} > 0
        AND ${t.pchiSen} >= 0 AND ${t.quartersOverLimit} >= 0`,
    ),
    check("flag_snapshots_config_version", sql`${t.configVersion} <> ''`),
    check("flag_snapshots_reasons_array", sql`jsonb_typeof(${t.reasons}) = 'array' AND jsonb_array_length(${t.reasons}) > 0`),
    check("flag_snapshots_reasons_no_ic", sql`${t.reasons}::text !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'`),
    unique("flag_snapshots_tenant_quarter").on(t.tenantId, t.quarter),
    // Lets a referral's (flag_snapshot_id, tenant_id) point here, so it acts on that tenant's own result.
    unique("flag_snapshots_id_tenant").on(t.id, t.tenantId),
    // Lets an override's (flag_snapshot_id, tenant_id, engine_flag) point here, so engine_flag is the real result.
    unique("flag_snapshots_id_tenant_flag").on(t.id, t.tenantId, t.flag),
    index("flag_snapshots_quarter_flag").on(t.quarter, t.flag),
  ],
);

// Ticket 6: override requests. The engine's result is never changed: an
// override records the officer's proposal beside it. The request is never
// edited; its decision lives on its OVERRIDE_APPROVAL alert (one source of
// truth, DATABASE.md), and only an approved one changes the displayed flag
// (ticket 7, via current_flags). Pending = its alert is OPEN.

export const overrides = pgTable(
  "overrides",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    flagSnapshotId: uuid("flag_snapshot_id").notNull(),
    engineFlag: text("engine_flag", { enum: FLAGS_LIST }).notNull(),
    proposedFlag: text("proposed_flag", { enum: FLAGS_LIST }).notNull(),
    reason: text("reason").notNull(),
    requestedByRole: text("requested_by_role").notNull(),
    submitKey: uuid("submit_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // engine_flag is the tenant's own stored result, not something the request claims.
    foreignKey({
      name: "overrides_snapshot_fk",
      columns: [t.flagSnapshotId, t.tenantId, t.engineFlag],
      foreignColumns: [flagSnapshots.id, flagSnapshots.tenantId, flagSnapshots.flag],
    }),
    check("overrides_flags", sql`${t.engineFlag} IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED') AND ${t.proposedFlag} IN ('GREEN', 'YELLOW', 'AMBER', 'PURPLE', 'RED')`),
    check("overrides_proposed_differs", sql`${t.proposedFlag} <> ${t.engineFlag}`),
    check("overrides_reason_length", sql`length(trim(${t.reason})) BETWEEN 20 AND 1000`),
    check("overrides_reason_no_ic", sql`${t.reason} !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'`),
    check("overrides_requested_by_officer", sql`${t.requestedByRole} = 'OFFICER'`),
    unique("overrides_submit_key").on(t.submitKey),
    // Lets an alert's (override_id, tenant_id) point here.
    unique("overrides_id_tenant").on(t.id, t.tenantId),
  ],
);

// Ticket 4: alerts for the Housing Manager. The sync raises RED_TRANSITION and
// ARREARS_ESCALATION; an override request raises OVERRIDE_APPROVAL (ticket 6),
// which points at its override. Decisions arrive in ticket 7.

export const SYNC_ALERT_KINDS = ["RED_TRANSITION", "ARREARS_ESCALATION"] as const;
export const ALERT_KINDS = [...SYNC_ALERT_KINDS, "OVERRIDE_APPROVAL"] as const;
export const ALERT_STATUSES = ["OPEN", "APPROVED", "REJECTED"] as const;

export const managerAlerts = pgTable(
  "manager_alerts",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    quarter: text("quarter").notNull(),
    kind: text("kind", { enum: ALERT_KINDS }).notNull(),
    overrideId: uuid("override_id"),
    status: text("status", { enum: ALERT_STATUSES }).notNull().default("OPEN"),
    decidedRole: text("decided_role"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (t) => [
    // An alert points at the stored snapshot that raised it.
    foreignKey({ name: "manager_alerts_snapshot_fk", columns: [t.tenantId, t.quarter], foreignColumns: [flagSnapshots.tenantId, flagSnapshots.quarter] }),
    // An override alert points at the same tenant's override; no other alert does.
    foreignKey({ name: "manager_alerts_override_fk", columns: [t.overrideId, t.tenantId], foreignColumns: [overrides.id, overrides.tenantId] }),
    check("manager_alerts_kind", sql`${t.kind} IN ('RED_TRANSITION', 'ARREARS_ESCALATION', 'OVERRIDE_APPROVAL')`),
    check("manager_alerts_override_link", sql`(${t.kind} = 'OVERRIDE_APPROVAL') = (${t.overrideId} IS NOT NULL)`),
    // One alert per override.
    unique("manager_alerts_override_unique").on(t.overrideId),
    // Lets a prepared action's (alert_id, tenant_id) point here.
    unique("manager_alerts_id_tenant").on(t.id, t.tenantId),
    // At most one pending override per tenant: one OPEN override alert per tenant.
    uniqueIndex("manager_alerts_one_open_override").on(t.tenantId).where(sql`${t.kind} = 'OVERRIDE_APPROVAL' AND ${t.status} = 'OPEN'`),
    check("manager_alerts_status", sql`${t.status} IN ('OPEN', 'APPROVED', 'REJECTED')`),
    // Decided means a Manager decided it, with a time; open means neither.
    check(
      "manager_alerts_decision",
      sql`(${t.status} = 'OPEN' AND ${t.decidedRole} IS NULL AND ${t.decidedAt} IS NULL)
        OR (${t.status} <> 'OPEN' AND ${t.decidedRole} = 'MANAGER' AND ${t.decidedAt} IS NOT NULL)`,
    ),
    check("manager_alerts_reject_comment", sql`${t.status} <> 'REJECTED' OR length(trim(coalesce(${t.comment}, ''))) > 0`),
    check("manager_alerts_comment_no_ic", sql`${t.comment} IS NULL OR ${t.comment} !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'`),
    // A comment, when given, is 10–1,000 characters (ticket 7, decision E); rejecting needs one.
    check("manager_alerts_comment_length", sql`${t.comment} IS NULL OR length(trim(${t.comment})) BETWEEN 10 AND 1000`),
    // A retried or concurrent sync cannot raise the same alert twice (DATABASE.md 3.5).
    uniqueIndex("manager_alerts_sync_unique").on(t.kind, t.tenantId, t.quarter).where(sql`${t.kind} <> 'OVERRIDE_APPROVAL'`),
    index("manager_alerts_status").on(t.status),
  ],
);

// Ticket 5: referrals. One-way: shown as "submitted", never edited (agency
// replies are Out). Each acts on one stored flag result, goes to the agency that
// matches that flag (trigger in migration 0012), and asks for that agency's own
// requests only.

export const AGENCY_CODES = Object.keys(AGENCIES) as Agency[];

/** CASE agency WHEN … THEN requests <@ ARRAY[…] END, from the same list the form uses. */
const requestsMatchAgency = (agency: unknown, requests: unknown) =>
  sql`CASE ${agency} ${sql.raw(
    AGENCY_CODES.map((a) => `WHEN '${a}' THEN ARRAY[${AGENCIES[a].requests.map((r) => `'${r.code}'`).join(", ")}]::text[]`).join(" "),
  )} END @> ${requests}`;

export const referrals = pgTable(
  "referrals",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    flagSnapshotId: uuid("flag_snapshot_id").notNull(),
    agency: text("agency", { enum: AGENCY_CODES as [Agency, ...Agency[]] }).notNull(),
    requests: text("requests").array().notNull(),
    notes: text("notes").notNull(),
    createdByRole: text("created_by_role").notNull(),
    submitKey: uuid("submit_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "referrals_snapshot_fk", columns: [t.flagSnapshotId, t.tenantId], foreignColumns: [flagSnapshots.id, flagSnapshots.tenantId] }),
    check("referrals_agency", sql`${t.agency} IN (${sql.raw(AGENCY_CODES.map((a) => `'${a}'`).join(", "))})`),
    check("referrals_requests_present", sql`cardinality(${t.requests}) > 0`),
    check("referrals_requests_match_agency", requestsMatchAgency(t.agency, t.requests)),
    check("referrals_notes_length", sql`length(trim(${t.notes})) BETWEEN 10 AND 1000`),
    check("referrals_notes_no_ic", sql`${t.notes} !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'`),
    check("referrals_created_by_officer", sql`${t.createdByRole} = 'OFFICER'`),
    // A double-clicked Submit is refused, not recorded twice.
    unique("referrals_submit_key").on(t.submitKey),
    // One referral per agency per flag result (decision B); a later sync allows a new one.
    unique("referrals_snapshot_agency").on(t.flagSnapshotId, t.agency),
    index("referrals_tenant_id").on(t.tenantId),
  ],
);

// Ticket 7: what an approval prepares. JPN issues it outside the system; the
// record is never edited. A trigger (migration 0018) refuses one unless its
// alert is APPROVED and the kind fits the alert (BRIEF: nothing prepared
// without approval).

export const PREPARED_KINDS = ["REASSESSMENT_NOTICE", "TRANSITION_PLAN", "RECOVERY_CASE", "RESTRUCTURING_PLAN"] as const;

export const preparedActions = pgTable(
  "prepared_actions",
  {
    id: id(),
    alertId: uuid("alert_id").notNull(),
    tenantId: uuid("tenant_id").notNull(),
    kind: text("kind", { enum: PREPARED_KINDS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "prepared_actions_alert_fk", columns: [t.alertId, t.tenantId], foreignColumns: [managerAlerts.id, managerAlerts.tenantId] }),
    check("prepared_actions_kind", sql`${t.kind} IN ('REASSESSMENT_NOTICE', 'TRANSITION_PLAN', 'RECOVERY_CASE', 'RESTRUCTURING_PLAN')`),
    unique("prepared_actions_alert_kind").on(t.alertId, t.kind),
    index("prepared_actions_tenant_id").on(t.tenantId),
  ],
);

// Ticket 2: the audit log. Append-only: triggers in migration 0003 reject every
// UPDATE, DELETE and TRUNCATE (owner included), and the app role may only INSERT
// and SELECT. `detail` holds codes and numbers, never sentences (DATABASE.md).

export const ACTOR_ROLES = ["OFFICER", "MANAGER", "SYSTEM"] as const;

/** Closed list: adding an action is a one-line migration (decision B, ticket 2). */
export const AUDIT_ACTIONS = [
  "SYNC_COMPLETED",
  "FLAG_CHANGED",
  "ALERT_RAISED",
  "REFERRAL_SUBMITTED",
  "OVERRIDE_REQUESTED",
  "ALERT_APPROVED",
  "ALERT_REJECTED",
] as const;

/** Tables an audit entry may point at; each arrives with its ticket. */
export const AUDIT_ENTITY_TYPES = [
  "sync_runs",
  "flag_snapshots",
  "referrals",
  "overrides",
  "manager_alerts",
  "prepared_actions",
] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorRole: text("actor_role", { enum: ACTOR_ROLES }).notNull(),
    action: text("action", { enum: AUDIT_ACTIONS }).notNull(),
    tenantId: uuid("tenant_id").references(() => tenants.id),
    entityType: text("entity_type", { enum: AUDIT_ENTITY_TYPES }),
    entityId: uuid("entity_id"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    check("audit_log_actor_role", sql`${t.actorRole} IN (${inList(ACTOR_ROLES)})`),
    check("audit_log_action", sql`${t.action} IN (${inList(AUDIT_ACTIONS)})`),
    check("audit_log_entity_type", sql`${t.entityType} IN (${inList(AUDIT_ENTITY_TYPES)})`),
    check("audit_log_entity_pair", sql`(${t.entityType} IS NULL) = (${t.entityId} IS NULL)`),
    check("audit_log_detail_object", sql`jsonb_typeof(${t.detail}) = 'object'`),
    // No full IC number anywhere in the detail (house rule 6).
    check("audit_log_detail_no_ic", sql`${t.detail}::text !~ '[0-9]{6}-?[0-9]{2}-?[0-9]{4}'`),
    index("audit_log_tenant_at").on(t.tenantId, t.at.desc()),
  ],
);

/** Each tenant's latest stored result and the flag it is shown with (migrations 0007, 0018). Read-only. */
export const currentFlags = pgView("current_flags", {
  tenantId: uuid("tenant_id").notNull(),
  quarter: text("quarter").notNull(),
  flagSnapshotId: uuid("flag_snapshot_id").notNull(),
  engineFlag: text("engine_flag", { enum: FLAGS_LIST }).notNull(),
  displayFlag: text("display_flag", { enum: FLAGS_LIST }).notNull(),
  pchiSen: integer("pchi_sen").notNull(),
  quartersOverLimit: integer("quarters_over_limit").notNull(),
}).existing();

/** The role the app server acts as (`SET ROLE sprn_app`); created by a custom migration. */
export const APP_ROLE = "sprn_app";
