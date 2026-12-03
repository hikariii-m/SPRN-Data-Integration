import type { EkasihCategory, MemberRole } from "@/types/sprn";

// Single source of truth for policy numbers (architecture.md §5).
// Every value here is a PROPOSED placeholder until JPN signs it off.
// Money is integer sen and weights are integer tenths: no floating point
// anywhere in the flag rules (CLAUDE.md rule 4, DATABASE.md conventions).
//
// CHANGING ANY NUMBER BELOW? Bump CONFIG_VERSION in the same commit. Every
// flag snapshot records the version it was computed with, and a test fails if
// a number changes while the version stays the same.

export const CONFIG_VERSION = "2026-12-03.1-placeholder";

/**
 * PLACEHOLDER, not an official figure. The per-capita B40 limit the PCHI is
 * compared against, in sen (RM 1,000). Replace with the value JPN confirms.
 */
export const B40_PCHI_LIMIT_SEN = 100_000;
export const B40_LIMIT_IS_PLACEHOLDER = true;

/** Yellow boundary band around the limit, in whole percent: ±10% (from the brief). */
export const YELLOW_BAND_PERCENT = 10;

/** Consecutive quarters over the limit before a tenant turns Red (from the brief). */
export const RED_CONSECUTIVE_QUARTERS = 2;

/** PROPOSED: any unpaid month counts as "in arrears". */
export const ARREARS_MIN_MONTHS = 1;

/** PROPOSED weights for the adjusted household size, in tenths of a person. */
export const MEMBER_WEIGHT_TENTHS: Record<MemberRole, number> = {
  HEAD: 10,
  SPOUSE: 7,
  ADULT: 7,
  CHILD: 5,
};

/** PROPOSED vulnerability weights, in tenths. */
export const EKASIH_WEIGHT_TENTHS: Record<EkasihCategory, number> = {
  NONE: 0,
  MISKIN: 5,
  MISKIN_TEGAR: 10,
};
export const OKU_WEIGHT_TENTHS = 5;

/** Everything above, in one object: the test compares it to the version. */
export const POLICY = {
  B40_PCHI_LIMIT_SEN,
  YELLOW_BAND_PERCENT,
  RED_CONSECUTIVE_QUARTERS,
  ARREARS_MIN_MONTHS,
  MEMBER_WEIGHT_TENTHS,
  EKASIH_WEIGHT_TENTHS,
  OKU_WEIGHT_TENTHS,
} as const;
