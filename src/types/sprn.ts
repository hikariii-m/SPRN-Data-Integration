// Core domain types for the SPRN MVP (architecture.md).
// The seed file is written in whole ringgit; everything read from the database
// and used by the engine is integer sen (money) and integer tenths (weights).

export type FlagStatus = "GREEN" | "YELLOW" | "AMBER" | "PURPLE" | "RED";

export type Agency = "EKASIH_JKM" | "LHDN_PADU" | "JPN_FINANCE_LEGAL" | "PR1MA_KPKT_RTO";

export type MemberRole = "HEAD" | "SPOUSE" | "ADULT" | "CHILD";

export type EkasihCategory = "NONE" | "MISKIN" | "MISKIN_TEGAR";

export interface HouseholdMember {
  role: MemberRole;
  age: number;
  oku: boolean;
}

// ---------- Seed source (src/data/seed.ts), written in whole ringgit ----------

/** One quarter of mocked agency data as written in the seed file (ringgit). */
export interface SeedQuarter {
  quarter: string; // e.g. "2026-Q4"
  incomeRM: number; // gross monthly household income (LHDN)
  arrearsRM: number; // outstanding rent (SPRN)
  arrearsMonths: number;
}

/** Seed record: what the mocked agencies would return for one tenant. Converted to sen by the seed. */
export interface TenantSeed {
  id: string; // URL-safe, e.g. "ls2-a-03-07"
  unit: string; // e.g. "LS2-A-03-07"
  block: "A" | "B";
  name: string; // synthetic
  icRef: string; // synthetic placeholder, never a real MyKAD
  leaseStart: string; // e.g. "Mar 2019"
  monthlyRentRM: number;
  declaredIncomeRM: number; // at onboarding
  declaredHouseholdSize: number; // at onboarding
  members: HouseholdMember[]; // PADU, current
  ekasih: EkasihCategory; // eKasih, the same every quarter in the demo
  quarters: SeedQuarter[]; // oldest first
}

// ---------- Runtime (read from the database): money in sen, weights in tenths ----------

/** One tenant as stored (units + tenants + household_members). */
export interface TenantProfile {
  id: string; // lower-cased unit code, used in routes
  unit: string;
  block: "A" | "B";
  name: string;
  icRef: string;
  leaseStart: string; // display, e.g. "Mar 2019"
  monthlyRentSen: number;
  declaredIncomeSen: number;
  declaredHouseholdSize: number;
  members: HouseholdMember[];
}

/** One quarter of agency data as stored in quarter_inputs. */
export interface QuarterInput {
  quarter: string;
  incomeSen: number;
  ekasih: EkasihCategory;
  arrearsSen: number;
  arrearsMonths: number;
}

export type ReasonCode =
  | "ARREARS_OVER_LIMIT"
  | "ALSO_MEETS_RED"
  | "ARREARS_AT_OR_UNDER_LIMIT"
  | "OVER_LIMIT_STREAK"
  | "OVER_LIMIT_FIRST"
  | "NEAR_LIMIT"
  | "BELOW_LIMIT";

/** Why a flag was given: a code plus the numbers it used. Shown in BM or English. */
export interface Reason {
  code: ReasonCode;
  pchiSen?: number;
  limitSen?: number;
  arrearsMonths?: number;
  quartersOverLimit?: number;
  bandPercent?: number;
}

export interface Household {
  adjustedSizeTenths: number;
  vulnerabilityTenths: number;
  adults: number;
  children: number;
  okuMembers: number;
}

export interface FlagResult {
  flag: FlagStatus;
  pchiSen: number;
  quartersOverLimit: number; // consecutive, ending this quarter
  reasons: Reason[];
}

/** Everything a flag snapshot holds: inputs used, rule used, result. */
export interface SnapshotValues extends FlagResult {
  quarter: string;
  input: QuarterInput;
  household: Household;
  limitSen: number;
  configVersion: string;
}

/** A quarter's result: stored in flag_snapshots, or computed on read until the sync stores it (ticket 4). */
export interface Snapshot extends SnapshotValues {
  stored: boolean;
}

/** One tenant with their quarter history, computed on the server. */
export interface TenantRecord {
  tenant: TenantProfile;
  history: Snapshot[]; // oldest first
  current: Snapshot; // the engine's latest saved result
  previous: Snapshot | null;
  /** The flag shown for the current result: an approved override's, else the engine's (current_flags). */
  display: { flag: FlagStatus; overridden: boolean };
}

export type AlertKind = "RED_TRANSITION" | "ARREARS_ESCALATION" | "OVERRIDE_APPROVAL";

export interface ManagerAlert {
  id: string;
  tenantId: string;
  kind: AlertKind;
  quarter?: string; // the synced quarter that raised it (sync alerts)
  priority: "HIGH" | "MEDIUM";
  createdAt: string;
  title: string;
  summary: string;
  ifApproved: string[];
  proposedFlag?: FlagStatus; // overrides only
  officerReason?: string; // overrides only
  /** Decided alerts only. */
  decision?: { status: "APPROVED" | "REJECTED"; decidedAt: string; comment: string | null; prepared: string[] };
}

export interface AuditEntry {
  id: string;
  at: string; // display timestamp
  actor: string;
  action: string;
  tenantId?: string;
  detail: string;
}
