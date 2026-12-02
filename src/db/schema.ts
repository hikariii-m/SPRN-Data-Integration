// Drizzle schema (DATABASE.md). Ticket 1: units, tenants, household_members.
// Changes go through generated migrations only: `npm run db:generate` (house rule 8).
// Money is integer sen; ⛔ rules from DATABASE.md are enforced as constraints here.

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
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

/** The role the app server acts as (`SET ROLE sprn_app`); created by a custom migration. */
export const APP_ROLE = "sprn_app";
