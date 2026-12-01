// Core domain types for the SPRN MVP (architecture.md).
// Money is whole ringgit in this UI prototype; the database ticket moves
// every stored money field to integer sen.

export type FlagStatus = "GREEN" | "YELLOW" | "AMBER" | "PURPLE" | "RED";

export type Agency = "EKASIH_JKM" | "LHDN_PADU" | "JPN_FINANCE_LEGAL" | "PR1MA_KPKT_RTO";

export type MemberRole = "HEAD" | "SPOUSE" | "ADULT" | "CHILD";

export type EkasihCategory = "NONE" | "MISKIN" | "MISKIN_TEGAR";

export interface HouseholdMember {
  role: MemberRole;
  age: number;
  oku: boolean;
}

/** One quarter of mocked agency data for a household (LHDN income, SPRN arrears). */
export interface QuarterInput {
  quarter: string; // e.g. "2026-Q4"
  incomeRM: number; // gross monthly household income (LHDN)
  arrearsRM: number; // outstanding rent (SPRN)
  arrearsMonths: number;
}

/** Seed record: what the mocked agencies would return for one tenant. */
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
  ekasih: EkasihCategory; // eKasih, current
  quarters: QuarterInput[]; // oldest first; last = current quarter
}

export interface FlagResult {
  flag: FlagStatus;
  pchi: number;
  quartersOverLimit: number; // consecutive, ending this quarter
  reasons: string[];
}

export interface QuarterSnapshot extends FlagResult {
  quarter: string;
  input: QuarterInput;
}

/** Seed + engine output, computed on the server. */
export interface TenantRecord {
  seed: TenantSeed;
  adjustedSize: number;
  vulnerabilityWeight: number;
  history: QuarterSnapshot[]; // oldest first
  current: QuarterSnapshot;
  previous: QuarterSnapshot | null;
}

export type AlertKind = "RED_TRANSITION" | "ARREARS_ESCALATION" | "OVERRIDE_APPROVAL";

export interface ManagerAlert {
  id: string;
  tenantId: string;
  kind: AlertKind;
  priority: "HIGH" | "MEDIUM";
  createdAt: string;
  title: string;
  summary: string;
  ifApproved: string[];
  proposedFlag?: FlagStatus; // overrides only
  officerReason?: string; // overrides only
}

export interface AuditEntry {
  id: string;
  at: string; // display timestamp
  actor: string;
  action: string;
  tenantId?: string;
  detail: string;
}
