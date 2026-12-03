// SYNTHETIC seed data modeled on PPR Lembah Subang 2. Every name, IC
// reference and figure here is made up for the MVP demo. Never put real
// tenant data or a real MyKAD number in this file.
//
// This file is the seed SOURCE only, written in whole ringgit and ages for
// readability. `npm run db:seed` (src/db/seed.ts) converts it to sen and birth
// years and loads units, tenants, household members, quarter inputs, Q1–Q3 sync
// runs and snapshots, and the earlier audit entries. The app reads only the
// database. Override requests below are still used in memory until ticket 6.

import type { AuditInput } from "@/lib/audit";
import type { FlagStatus, HouseholdMember, TenantSeed } from "@/types/sprn";

export const PILOT_SITE = "PPR Lembah Subang 2";
export const QUARTERS = ["2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"] as const;
export const CURRENT_QUARTER = "2026-Q4";
export const LAST_SYNC_AT = "Tue 1 Dec 2026, 09:12";
/** The same moment, for ordering generated audit entries against stored ones. */
export const LAST_SYNC_AT_ISO = "2026-12-01T09:12:00+08:00";
/** Ages below are as at this year; the database stores birth_year = this year − age. */
export const AGE_REFERENCE_YEAR = 2026;

const RENT = 124;

const m = (role: HouseholdMember["role"], age: number, oku = false): HouseholdMember => ({ role, age, oku });

/**
 * Quarters the seed records as already synced, with the time each sync ran
 * (Malaysia time). Q4 is left for the live demo: its inputs are stored, and the
 * Sync button (ticket 4) computes and saves its snapshots.
 */
export const SEEDED_SYNCS = [
  { quarter: "2026-Q1", at: "2026-03-02T09:00:00+08:00" },
  { quarter: "2026-Q2", at: "2026-06-01T09:00:00+08:00" },
  { quarter: "2026-Q3", at: "2026-09-01T09:00:00+08:00" },
] as const;

/** Builds four quarters from per-quarter incomes and [arrearsRM, months] pairs. */
function q(incomes: number[], arrears: [number, number][] = []) {
  return QUARTERS.map((quarter, i) => ({
    quarter,
    incomeRM: incomes[i] ?? incomes[incomes.length - 1],
    arrearsRM: arrears[i]?.[0] ?? 0,
    arrearsMonths: arrears[i]?.[1] ?? 0,
  }));
}

export const TENANTS: TenantSeed[] = [
  {
    id: "ls2-a-03-07", unit: "LS2-A-03-07", block: "A", name: "Siti Aminah bt Rahman", icRef: "SYN-0307-xxxx",
    leaseStart: "Mar 2019", monthlyRentRM: RENT, declaredIncomeRM: 3600, declaredHouseholdSize: 4,
    members: [m("HEAD", 41), m("SPOUSE", 44, true), m("CHILD", 15), m("CHILD", 11), m("CHILD", 6)],
    ekasih: "MISKIN",
    quarters: q([3100, 3000, 2900, 2754], [[0, 0], [0, 0], [0, 0], [496, 4]]),
  },
  {
    id: "ls2-b-11-02", unit: "LS2-B-11-02", block: "B", name: "Ravi a/l Subramaniam", icRef: "SYN-1102-xxxx",
    leaseStart: "Jan 2018", monthlyRentRM: RENT, declaredIncomeRM: 2900, declaredHouseholdSize: 3,
    members: [m("HEAD", 46), m("SPOUSE", 43), m("CHILD", 12)],
    ekasih: "NONE",
    quarters: q([4800], [[0, 0], [372, 3], [744, 6], [1116, 9]]),
  },
  {
    id: "ls2-a-08-14", unit: "LS2-A-08-14", block: "A", name: "Tan Wei Ming", icRef: "SYN-0814-xxxx",
    leaseStart: "Aug 2020", monthlyRentRM: RENT, declaredIncomeRM: 2600, declaredHouseholdSize: 4,
    members: [m("HEAD", 38), m("SPOUSE", 36), m("CHILD", 9), m("CHILD", 5)],
    ekasih: "NONE",
    quarters: q([2700, 2650, 5076, 5279]),
  },
  {
    id: "ls2-b-05-09", unit: "LS2-B-05-09", block: "B", name: "Nor Azlina bt Ismail", icRef: "SYN-0509-xxxx",
    leaseStart: "Jun 2021", monthlyRentRM: RENT, declaredIncomeRM: 3100, declaredHouseholdSize: 6,
    members: [m("HEAD", 39), m("ADULT", 19), m("CHILD", 16), m("CHILD", 13), m("CHILD", 10), m("CHILD", 7)],
    ekasih: "NONE",
    quarters: q([3200, 3500, 3300, 3774]),
  },
  {
    id: "ls2-a-12-01", unit: "LS2-A-12-01", block: "A", name: "Mohd Faizal b Osman", icRef: "SYN-1201-xxxx",
    leaseStart: "Feb 2017", monthlyRentRM: RENT, declaredIncomeRM: 1900, declaredHouseholdSize: 4,
    members: [m("HEAD", 52), m("SPOUSE", 48), m("CHILD", 17), m("CHILD", 14)],
    ekasih: "MISKIN_TEGAR",
    quarters: q([1684], [[0, 0], [0, 0], [124, 1], [248, 2]]),
  },
  {
    id: "ls2-b-02-11", unit: "LS2-B-02-11", block: "B", name: "Lim Mei Ling", icRef: "SYN-0211-xxxx",
    leaseStart: "Sep 2016", monthlyRentRM: RENT, declaredIncomeRM: 1400, declaredHouseholdSize: 2,
    members: [m("HEAD", 45), m("ADULT", 72)],
    ekasih: "NONE",
    quarters: q([1258], [[0, 0], [0, 0], [248, 2], [0, 0]]),
  },
  {
    id: "ls2-a-06-04", unit: "LS2-A-06-04", block: "A", name: "Kavitha a/p Muthu", icRef: "SYN-0604-xxxx",
    leaseStart: "Nov 2019", monthlyRentRM: RENT, declaredIncomeRM: 2700, declaredHouseholdSize: 5,
    members: [m("HEAD", 40), m("SPOUSE", 42), m("CHILD", 14), m("CHILD", 10), m("CHILD", 3)],
    ekasih: "NONE",
    quarters: q([2816]),
  },
  {
    id: "ls2-b-09-06", unit: "LS2-B-09-06", block: "B", name: "Ahmad Zaki b Hassan", icRef: "SYN-0906-xxxx",
    leaseStart: "Apr 2022", monthlyRentRM: RENT, declaredIncomeRM: 1650, declaredHouseholdSize: 3,
    members: [m("HEAD", 33), m("SPOUSE", 30), m("CHILD", 4)],
    ekasih: "NONE",
    quarters: q([1700, 1750, 1800, 3542]),
  },
  {
    id: "ls2-b-07-03", unit: "LS2-B-07-03", block: "B", name: "Wong Kar Fai", icRef: "SYN-0703-xxxx",
    leaseStart: "Jul 2018", monthlyRentRM: RENT, declaredIncomeRM: 1500, declaredHouseholdSize: 2,
    members: [m("HEAD", 58), m("SPOUSE", 55)],
    ekasih: "NONE",
    quarters: q([1600, 1650, 2040, 2125]),
  },
  {
    id: "ls2-a-10-05", unit: "LS2-A-10-05", block: "A", name: "Farah Hanim bt Yusof", icRef: "SYN-1005-xxxx",
    leaseStart: "May 2023", monthlyRentRM: RENT, declaredIncomeRM: 1500, declaredHouseholdSize: 3,
    members: [m("HEAD", 29), m("CHILD", 6), m("CHILD", 2)],
    ekasih: "MISKIN",
    quarters: q([1500]),
  },
  {
    id: "ls2-b-03-12", unit: "LS2-B-03-12", block: "B", name: "Gopal a/l Krishnan", icRef: "SYN-0312-xxxx",
    leaseStart: "Oct 2015", monthlyRentRM: RENT, declaredIncomeRM: 1500, declaredHouseholdSize: 2,
    members: [m("HEAD", 61), m("ADULT", 66, true)],
    ekasih: "NONE",
    quarters: q([1320], [[0, 0], [0, 0], [248, 2], [248, 2]]),
  },
  {
    id: "ls2-a-01-02", unit: "LS2-A-01-02", block: "A", name: "Chong Siew Lan", icRef: "SYN-0102-xxxx",
    leaseStart: "Dec 2014", monthlyRentRM: RENT, declaredIncomeRM: 2200, declaredHouseholdSize: 3,
    members: [m("HEAD", 50), m("SPOUSE", 51), m("CHILD", 19)],
    ekasih: "NONE",
    quarters: q([4620]),
  },
];

/** Officer override requests waiting for the Housing Manager (seeded). */
export const PENDING_OVERRIDES: {
  id: string; tenantId: string; proposedFlag: FlagStatus; reason: string; createdAt: string;
}[] = [
  {
    id: "ovr-0509", tenantId: "ls2-b-05-09", proposedFlag: "GREEN", createdAt: "1 Dec 2026, 11:30",
    reason: "Gig income has been stable for 12 months per EPF statements the tenant provided; the Q4 rise is seasonal.",
  },
  {
    id: "ovr-0906", tenantId: "ls2-b-09-06", proposedFlag: "GREEN", createdAt: "1 Dec 2026, 10:05",
    reason: "Q4 income includes a one-off contract bonus. Payslips show base pay unchanged; re-check next quarter.",
  },
];

/**
 * Earlier audit entries, loaded into audit_log by the seed (ticket 2). Times are
 * Malaysia time. `detail` is codes and numbers only; the screen builds the text.
 * The current-quarter sync entries are generated from the engine until ticket 4.
 */
export type SeedAuditEntry = AuditInput extends infer T
  ? T extends AuditInput
    ? Omit<T, "tenantId" | "entityType" | "entityId"> & { at: string; unit?: string }
    : never
  : never;

export const PAST_AUDIT: SeedAuditEntry[] = [
  { at: "2026-09-01T09:05:00+08:00", actorRole: "SYSTEM", action: "SYNC_COMPLETED", detail: { from: "2026-Q2", to: "2026-Q3", flagChanges: 4, alertsRaised: 1 } },
  { at: "2026-09-02T10:21:00+08:00", actorRole: "OFFICER", action: "REFERRAL_SUBMITTED", unit: "LS2-A-12-01", detail: { agency: "EKASIH_JKM" } },
  { at: "2026-09-03T15:02:00+08:00", actorRole: "MANAGER", action: "ALERT_APPROVED", unit: "LS2-B-11-02", detail: { kind: "ARREARS_ESCALATION" } },
  { at: "2026-12-01T10:05:00+08:00", actorRole: "OFFICER", action: "OVERRIDE_REQUESTED", unit: "LS2-B-09-06", detail: { engineFlag: "YELLOW", proposedFlag: "GREEN" } },
  { at: "2026-12-01T11:30:00+08:00", actorRole: "OFFICER", action: "OVERRIDE_REQUESTED", unit: "LS2-B-05-09", detail: { engineFlag: "YELLOW", proposedFlag: "GREEN" } },
];
