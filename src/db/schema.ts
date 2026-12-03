// Drizzle schema (DATABASE.md). Ticket 1: units, tenants, household_members.
// Changes go through generated migrations only: `npm run db:generate` (house rule 8).
// Money is integer sen; ⛔ rules from DATABASE.md are enforced as constraints here.

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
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

/** The role the app server acts as (`SET ROLE sprn_app`); created by a custom migration. */
export const APP_ROLE = "sprn_app";
