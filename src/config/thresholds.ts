import type { EkasihCategory, MemberRole } from "@/types/sprn";

// Single source of truth for policy numbers (architecture.md §5).
// Every value here is a PROPOSED placeholder until JPN signs it off.

/**
 * PLACEHOLDER, not an official figure. The per-capita B40 limit the PCHI is
 * compared against. Replace with the value JPN confirms (open decision #1).
 */
export const B40_PCHI_LIMIT_RM = 1000;
export const B40_LIMIT_IS_PLACEHOLDER = true;

/** Yellow boundary band around the limit: ±10% (from the brief). */
export const YELLOW_BAND = 0.1;

/** Consecutive quarters over the limit before a tenant turns Red (from the brief). */
export const RED_CONSECUTIVE_QUARTERS = 2;

/** PROPOSED: any unpaid month counts as "in arrears" (open decision #2). */
export const ARREARS_MIN_MONTHS = 1;

/** PROPOSED weights for the adjusted household size (open decision #3). */
export const MEMBER_WEIGHTS: Record<MemberRole, number> = {
  HEAD: 1.0,
  SPOUSE: 0.7,
  ADULT: 0.7,
  CHILD: 0.5,
};

/** PROPOSED vulnerability weights (open decision #3). */
export const EKASIH_WEIGHTS: Record<EkasihCategory, number> = {
  NONE: 0,
  MISKIN: 0.5,
  MISKIN_TEGAR: 1.0,
};
export const OKU_WEIGHT = 0.5;
