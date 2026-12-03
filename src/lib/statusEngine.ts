// Pure TypeScript flag engine (architecture.md §5). No React, no dates, no
// floating point: money is integer sen, weights are integer tenths, and the
// same input always gives the same output. Imported by server code only, so
// the browser never decides a flag. Reasons are codes with numbers; the screen
// turns them into sentences (src/lib/reasons.ts).

import {
  ARREARS_MIN_MONTHS,
  B40_PCHI_LIMIT_SEN,
  CONFIG_VERSION,
  EKASIH_WEIGHT_TENTHS,
  MEMBER_WEIGHT_TENTHS,
  OKU_WEIGHT_TENTHS,
  RED_CONSECUTIVE_QUARTERS,
  YELLOW_BAND_PERCENT,
} from "@/config/thresholds";
import type { EkasihCategory, FlagResult, Household, HouseholdMember, QuarterInput, Reason, SnapshotValues } from "@/types/sprn";

export interface EngineConfig {
  limitSen: number;
  bandPercent: number;
  redQuarters: number;
  arrearsMinMonths: number;
  version: string;
}

export const DEFAULT_CONFIG: EngineConfig = {
  limitSen: B40_PCHI_LIMIT_SEN,
  bandPercent: YELLOW_BAND_PERCENT,
  redQuarters: RED_CONSECUTIVE_QUARTERS,
  arrearsMinMonths: ARREARS_MIN_MONTHS,
  version: CONFIG_VERSION,
};

/** The engine needs only each member's role and OKU status (not their age). */
export type MemberLike = Pick<HouseholdMember, "role" | "oku">;

const isAdult = (m: MemberLike) => m.role !== "CHILD";

/** Household weights and counts, in tenths and whole people. */
export function householdOf(members: MemberLike[], ekasih: EkasihCategory): Household {
  const okuMembers = members.filter((m) => m.oku).length;
  return {
    adjustedSizeTenths: members.reduce((sum, m) => sum + MEMBER_WEIGHT_TENTHS[m.role], 0),
    vulnerabilityTenths: EKASIH_WEIGHT_TENTHS[ekasih] + okuMembers * OKU_WEIGHT_TENTHS,
    adults: members.filter(isAdult).length,
    children: members.filter((m) => !isAdult(m)).length,
    okuMembers,
  };
}

/**
 * PCHI in sen = round(income_sen × 10 ÷ (adjusted_size_tenths + vulnerability_tenths)),
 * half rounded up (DATABASE.md). Integer arithmetic only.
 */
export function computePchiSen(incomeSen: number, adjustedSizeTenths: number, vulnerabilityTenths: number): number {
  const denominator = adjustedSizeTenths + vulnerabilityTenths;
  if (!Number.isInteger(incomeSen) || incomeSen < 0) throw new Error("Income must be whole, non-negative sen");
  if (!Number.isInteger(denominator) || denominator <= 0) throw new Error("Household denominator must be a positive whole number of tenths");
  const numerator = incomeSen * 10;
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/**
 * Classify one quarter. Rules are checked in order and the first match wins
 * (architecture.md §5):
 *  1. In arrears and over the limit        → PURPLE (notes if Red also applies)
 *  2. In arrears and at/under the limit    → AMBER
 *  3. Over the limit ≥ N quarters in a row → RED
 *  4. Over the limit for fewer than N quarters, or within ±band of it → YELLOW
 *  5. Otherwise                            → GREEN
 */
export function classify(
  pchiSen: number,
  arrearsMonths: number,
  quartersOverLimit: number,
  cfg: EngineConfig = DEFAULT_CONFIG,
): FlagResult {
  const over = pchiSen > cfg.limitSen;
  const inArrears = arrearsMonths >= cfg.arrearsMinMonths;
  // |pchi − limit| ≤ limit × band%, kept in integers.
  const inBand = Math.abs(pchiSen - cfg.limitSen) * 100 <= cfg.limitSen * cfg.bandPercent;
  const base = { pchiSen, limitSen: cfg.limitSen };
  const reasons: Reason[] = [];

  if (inArrears && over) {
    reasons.push({ code: "ARREARS_OVER_LIMIT", ...base, arrearsMonths });
    if (quartersOverLimit >= cfg.redQuarters) reasons.push({ code: "ALSO_MEETS_RED", quartersOverLimit });
    return { flag: "PURPLE", pchiSen, quartersOverLimit, reasons };
  }
  if (inArrears) {
    reasons.push({ code: "ARREARS_AT_OR_UNDER_LIMIT", ...base, arrearsMonths });
    return { flag: "AMBER", pchiSen, quartersOverLimit, reasons };
  }
  if (quartersOverLimit >= cfg.redQuarters) {
    reasons.push({ code: "OVER_LIMIT_STREAK", ...base, quartersOverLimit });
    return { flag: "RED", pchiSen, quartersOverLimit, reasons };
  }
  if (over) {
    reasons.push({ code: "OVER_LIMIT_FIRST", ...base, quartersOverLimit });
    return { flag: "YELLOW", pchiSen, quartersOverLimit, reasons };
  }
  if (inBand) {
    reasons.push({ code: "NEAR_LIMIT", ...base, bandPercent: cfg.bandPercent });
    return { flag: "YELLOW", pchiSen, quartersOverLimit, reasons };
  }
  reasons.push({ code: "BELOW_LIMIT", ...base });
  return { flag: "GREEN", pchiSen, quartersOverLimit, reasons };
}

/**
 * Everything a flag snapshot stores for one quarter: the inputs used, the rule
 * used and the result. `previousStreak` is the previous quarter's
 * quarters_over_limit (0 for the first quarter).
 */
export function classifyQuarter(
  input: QuarterInput,
  members: MemberLike[],
  previousStreak: number,
  cfg: EngineConfig = DEFAULT_CONFIG,
): SnapshotValues {
  const household = householdOf(members, input.ekasih);
  const pchiSen = computePchiSen(input.incomeSen, household.adjustedSizeTenths, household.vulnerabilityTenths);
  const streak = pchiSen > cfg.limitSen ? previousStreak + 1 : 0;
  const result = classify(pchiSen, input.arrearsMonths, streak, cfg);
  return { ...result, quarter: input.quarter, input, household, limitSen: cfg.limitSen, configVersion: cfg.version };
}

/** "2026-Q4" → "2027-Q1". */
export function nextQuarter(quarter: string): string {
  const m = /^([0-9]{4})-Q([1-4])$/.exec(quarter);
  if (!m) throw new Error(`Bad quarter ${quarter}`);
  const [year, q] = [Number(m[1]), Number(m[2])];
  return q === 4 ? `${year + 1}-Q1` : `${year}-Q${q + 1}`;
}

/**
 * The streak to carry into `quarter`: the previous result's, but only if it is
 * the quarter just before. A missing quarter breaks "in a row" (BRIEF: Red is
 * over the limit for 2 quarters in a row).
 */
export function streakBefore(quarter: string, previous: { quarter: string; quartersOverLimit: number } | undefined): number {
  return previous && nextQuarter(previous.quarter) === quarter ? previous.quartersOverLimit : 0;
}

/** Runs the engine over quarters in order (oldest first), carrying the streak. */
export function classifyHistory(
  inputs: QuarterInput[],
  members: MemberLike[],
  cfg: EngineConfig = DEFAULT_CONFIG,
): SnapshotValues[] {
  const out: SnapshotValues[] = [];
  for (const input of inputs) {
    out.push(classifyQuarter(input, members, streakBefore(input.quarter, out.at(-1)), cfg));
  }
  return out;
}
