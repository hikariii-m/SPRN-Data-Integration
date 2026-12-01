// Pure TypeScript flag engine (architecture.md §5). No React, no dates read
// inside: the same input always gives the same output. Imported by server
// code only, so the browser never decides a flag.

import {
  ARREARS_MIN_MONTHS,
  B40_PCHI_LIMIT_RM,
  EKASIH_WEIGHTS,
  MEMBER_WEIGHTS,
  OKU_WEIGHT,
  RED_CONSECUTIVE_QUARTERS,
  YELLOW_BAND,
} from "@/config/thresholds";
import type {
  EkasihCategory,
  FlagResult,
  HouseholdMember,
  QuarterInput,
  QuarterSnapshot,
} from "@/types/sprn";

export interface EngineConfig {
  limit: number;
  band: number;
  redQuarters: number;
  arrearsMinMonths: number;
}

export const DEFAULT_CONFIG: EngineConfig = {
  limit: B40_PCHI_LIMIT_RM,
  band: YELLOW_BAND,
  redQuarters: RED_CONSECUTIVE_QUARTERS,
  arrearsMinMonths: ARREARS_MIN_MONTHS,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function adjustedHouseholdSize(members: HouseholdMember[]): number {
  return round1(members.reduce((sum, m) => sum + MEMBER_WEIGHTS[m.role], 0));
}

export function vulnerabilityWeight(members: HouseholdMember[], ekasih: EkasihCategory): number {
  const okuCount = members.filter((m) => m.oku).length;
  return round1(EKASIH_WEIGHTS[ekasih] + okuCount * OKU_WEIGHT);
}

/** PCHI = income ÷ (adjusted household size + vulnerability weight), whole ringgit. */
export function computePchi(incomeRM: number, adjustedSize: number, vulnWeight: number): number {
  const denominator = adjustedSize + vulnWeight;
  if (denominator <= 0) throw new Error("Household denominator must be positive");
  return Math.round(incomeRM / denominator);
}

/**
 * Classify one quarter. Rules are checked in order and the first match wins
 * (architecture.md §5):
 *  1. In arrears and over the limit        → PURPLE
 *  2. In arrears and at/under the limit    → AMBER
 *  3. Over the limit ≥ N quarters in a row → RED
 *  4. Within ±band of the limit, or over it for fewer than N quarters → YELLOW
 *  5. Otherwise                            → GREEN
 */
export function classify(
  pchi: number,
  arrearsMonths: number,
  quartersOverLimit: number,
  cfg: EngineConfig = DEFAULT_CONFIG,
): FlagResult {
  const over = pchi > cfg.limit;
  const inArrears = arrearsMonths >= cfg.arrearsMinMonths;
  const inBand = Math.abs(pchi - cfg.limit) <= cfg.limit * cfg.band;
  const reasons: string[] = [];

  if (inArrears && over) {
    reasons.push(`In arrears for ${arrearsMonths} month(s) while PCHI RM ${pchi} is above the limit: ability to pay is established.`);
    if (quartersOverLimit >= cfg.redQuarters) {
      reasons.push(`Also meets Red criteria: over the limit ${quartersOverLimit} quarters in a row.`);
    }
    return { flag: "PURPLE", pchi, quartersOverLimit, reasons };
  }
  if (inArrears) {
    reasons.push(`In arrears for ${arrearsMonths} month(s) while PCHI RM ${pchi} is at or below the limit: reads as inability to pay.`);
    return { flag: "AMBER", pchi, quartersOverLimit, reasons };
  }
  if (quartersOverLimit >= cfg.redQuarters) {
    reasons.push(`PCHI above the limit for ${quartersOverLimit} quarters in a row, with no arrears.`);
    return { flag: "RED", pchi, quartersOverLimit, reasons };
  }
  if (over) {
    reasons.push(`PCHI above the limit for ${quartersOverLimit} quarter so far: monitor before reassessment.`);
    return { flag: "YELLOW", pchi, quartersOverLimit, reasons };
  }
  if (inBand) {
    reasons.push(`PCHI RM ${pchi} is within ±${Math.round(cfg.band * 100)}% of the limit: boundary case to monitor.`);
    return { flag: "YELLOW", pchi, quartersOverLimit, reasons };
  }
  reasons.push(`PCHI RM ${pchi} is below the limit and rent is up to date.`);
  return { flag: "GREEN", pchi, quartersOverLimit, reasons };
}

/** Run the engine over every quarter in order, tracking consecutive quarters over the limit. */
export function classifyHistory(
  quarters: QuarterInput[],
  adjustedSize: number,
  vulnWeight: number,
  cfg: EngineConfig = DEFAULT_CONFIG,
): QuarterSnapshot[] {
  let streak = 0;
  return quarters.map((input) => {
    const pchi = computePchi(input.incomeRM, adjustedSize, vulnWeight);
    streak = pchi > cfg.limit ? streak + 1 : 0;
    const result = classify(pchi, input.arrearsMonths, streak, cfg);
    return { ...result, quarter: input.quarter, input };
  });
}
