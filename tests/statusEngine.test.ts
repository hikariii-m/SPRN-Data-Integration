import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONFIG_VERSION, POLICY } from "@/config/thresholds";
import { TENANTS } from "@/data/seed";
import { toSeedRows } from "@/db/seed";
import { buildHistory } from "@/lib/history";
import { describeReason } from "@/lib/reasons";
import { classify, classifyHistory, classifyQuarter, computePchiSen, householdOf, nextQuarter, type EngineConfig } from "@/lib/statusEngine";
import { formatSen } from "@/lib/flags";
import type { QuarterInput } from "@/types/sprn";

// One test per precedence rule (architecture.md §5), plus the edges. All sen and tenths.
const cfg: EngineConfig = { limitSen: 100_000, bandPercent: 10, redQuarters: 2, arrearsMinMonths: 1, version: "test" };

describe("classify", () => {
  it("1. arrears and over the limit → PURPLE", () => {
    expect(classify(150_000, 3, 1, cfg).flag).toBe("PURPLE");
  });
  it("1. PURPLE wins over RED and notes it", () => {
    const r = classify(150_000, 3, 2, cfg);
    expect(r.flag).toBe("PURPLE");
    expect(r.reasons.map((x) => x.code)).toEqual(["ARREARS_OVER_LIMIT", "ALSO_MEETS_RED"]);
  });
  it("2. arrears and at/under the limit → AMBER, including exactly at the limit", () => {
    expect(classify(60_000, 2, 0, cfg).flag).toBe("AMBER");
    expect(classify(100_000, 1, 0, cfg).flag).toBe("AMBER");
  });
  it("2. one sen over the limit with arrears → PURPLE", () => {
    expect(classify(100_001, 1, 1, cfg).flag).toBe("PURPLE");
  });
  it("3. over the limit for 2 quarters, no arrears → RED", () => {
    expect(classify(120_000, 0, 2, cfg).flag).toBe("RED");
  });
  it("4. over the limit for 1 quarter → YELLOW (not yet Red)", () => {
    expect(classify(160_000, 0, 1, cfg).flag).toBe("YELLOW");
  });
  it("4. within ±10% of the limit → YELLOW, at both band edges", () => {
    expect(classify(90_000, 0, 0, cfg).flag).toBe("YELLOW");
    expect(classify(100_000, 0, 0, cfg).flag).toBe("YELLOW");
  });
  it("5. one sen below the band, no arrears → GREEN", () => {
    expect(classify(89_999, 0, 0, cfg).flag).toBe("GREEN");
  });
  it("gives reason codes with the numbers used, and readable text", () => {
    const r = classify(65_600, 4, 0, cfg);
    expect(r.reasons).toEqual([{ code: "ARREARS_AT_OR_UNDER_LIMIT", pchiSen: 65_600, limitSen: 100_000, arrearsMonths: 4 }]);
    expect(describeReason(r.reasons[0])).toBe(
      "In arrears for 4 months while PCHI RM 656 is at or below the limit: reads as inability to pay.",
    );
  });
});

describe("computePchiSen", () => {
  it("divides income by adjusted size plus vulnerability weight, in tenths", () => {
    // RM 2,754 ÷ (3.2 + 1.0) = RM 655.714… → 65,571 sen
    expect(computePchiSen(275_400, 32, 10)).toBe(65_571);
  });
  it("rounds half up", () => {
    expect(computePchiSen(15, 10, 10)).toBe(8); // 7.5 → 8
    expect(computePchiSen(13, 10, 10)).toBe(7); // 6.5 → 7
    expect(computePchiSen(12, 10, 10)).toBe(6);
  });
  it("refuses a zero denominator, fractions of sen and negative income", () => {
    expect(() => computePchiSen(100_000, 0, 0)).toThrow();
    expect(() => computePchiSen(100.5, 10, 0)).toThrow();
    expect(() => computePchiSen(-1, 10, 0)).toThrow();
  });
  it("stays exact at the largest income an integer column can hold", () => {
    // 2,147,483,647 sen × 10 ÷ 1.0 person: intermediate values stay far below 2^53.
    expect(computePchiSen(2_147_483_647, 10, 0)).toBe(2_147_483_647);
    expect(computePchiSen(2_147_483_647, 30, 0)).toBe(715_827_882); // 715,827,882.33 → down
  });
  it("refuses an empty household rather than dividing by zero", () => {
    const h = householdOf([], "NONE");
    expect(() => computePchiSen(100_000, h.adjustedSizeTenths, h.vulnerabilityTenths)).toThrow(/denominator/);
  });
});

describe("householdOf", () => {
  it("weighs members and counts adults, children and OKU", () => {
    const h = householdOf(
      [{ role: "HEAD", oku: false }, { role: "SPOUSE", oku: true }, { role: "CHILD", oku: false }, { role: "CHILD", oku: false }],
      "MISKIN",
    );
    expect(h).toEqual({ adjustedSizeTenths: 27, vulnerabilityTenths: 10, adults: 2, children: 2, okuMembers: 1 });
  });
});

const q = (quarter: string, incomeSen: number, arrearsMonths = 0): QuarterInput => ({
  quarter, incomeSen, ekasih: "NONE", arrearsSen: arrearsMonths * 12_400, arrearsMonths,
});
const single = [{ role: "HEAD" as const, oku: false }];

describe("classifyHistory", () => {
  it("turns Red only on the second consecutive quarter over the limit", () => {
    const inputs = [q("2026-Q1", 80_000), q("2026-Q2", 120_000), q("2026-Q3", 125_000)];
    expect(classifyHistory(inputs, single, cfg).map((s) => s.flag)).toEqual(["GREEN", "YELLOW", "RED"]);
  });
  it("resets the streak when a quarter drops back under the limit", () => {
    const inputs = [q("2026-Q1", 120_000), q("2026-Q2", 80_000), q("2026-Q3", 120_000)];
    expect(classifyHistory(inputs, single, cfg).map((s) => s.quartersOverLimit)).toEqual([1, 0, 1]);
  });
  it("does not count a missing quarter as 'in a row'", () => {
    const inputs = [q("2026-Q1", 120_000), q("2026-Q3", 125_000)]; // Q2 missing
    expect(classifyHistory(inputs, single, cfg).map((s) => [s.quartersOverLimit, s.flag])).toEqual([
      [1, "YELLOW"],
      [1, "YELLOW"],
    ]);
  });
  it("carries the streak across a year end", () => {
    const inputs = [q("2026-Q4", 120_000), q("2027-Q1", 125_000)];
    expect(classifyHistory(inputs, single, cfg).map((s) => s.flag)).toEqual(["YELLOW", "RED"]);
    expect(nextQuarter("2026-Q4")).toBe("2027-Q1");
  });
  it("records the limit and config version each result used", () => {
    const [s] = classifyHistory([q("2026-Q1", 80_000)], single, cfg);
    expect([s.limitSen, s.configVersion]).toEqual([100_000, "test"]);
  });
});

describe("buildHistory", () => {
  it("keeps stored quarters as stored and computes the rest, carrying the streak", () => {
    const inputs = [q("2026-Q1", 120_000), q("2026-Q2", 125_000), q("2026-Q3", 130_000)];
    const stored = classifyHistory(inputs.slice(0, 2), single, cfg);
    const h = buildHistory(single, inputs, stored, cfg);
    expect(h.map((s) => [s.quarter, s.flag, s.quartersOverLimit, s.stored])).toEqual([
      ["2026-Q1", "YELLOW", 1, true],
      ["2026-Q2", "RED", 2, true],
      ["2026-Q3", "RED", 3, false],
    ]);
  });
  it("breaks the streak across a gap between a stored and a computed quarter", () => {
    const inputs = [q("2026-Q1", 120_000), q("2026-Q3", 125_000)];
    const stored = classifyHistory(inputs.slice(0, 1), single, cfg);
    expect(buildHistory(single, inputs, stored, cfg).map((s) => s.flag)).toEqual(["YELLOW", "YELLOW"]);
  });
  it("never recomputes a stored quarter, even if the rules have changed since", () => {
    const inputs = [q("2026-Q1", 95_000)];
    const stored = classifyHistory(inputs, single, cfg); // YELLOW under a RM 1,000 limit
    const h = buildHistory(single, inputs, stored, { ...cfg, limitSen: 200_000, version: "newer" });
    expect([h[0].flag, h[0].configVersion]).toEqual(["YELLOW", "test"]);
  });
});

describe("the integer engine gives the same flags as the old ringgit engine", () => {
  // Flags and streaks for Q1–Q4, recorded from the floating-point engine just before ticket 3 replaced it.
  // Covers the 12 demo tenants only. For other inputs the result can differ at the band edges, on purpose:
  // the old engine rounded PCHI to whole ringgit first (RM 899.60 → 900, Yellow); the new one compares
  // in sen (89,960 sen, Green), which is the more exact reading of the rule.
  const BEFORE: Record<string, string> = {
    "LS2-A-03-07": "GREEN:0 GREEN:0 GREEN:0 AMBER:0",
    "LS2-B-11-02": "YELLOW:1 PURPLE:2 PURPLE:3 PURPLE:4",
    "LS2-A-08-14": "YELLOW:0 YELLOW:0 YELLOW:1 RED:2",
    "LS2-B-05-09": "GREEN:0 YELLOW:0 GREEN:0 YELLOW:1",
    "LS2-A-12-01": "GREEN:0 GREEN:0 AMBER:0 AMBER:0",
    "LS2-B-02-11": "GREEN:0 GREEN:0 AMBER:0 GREEN:0",
    "LS2-A-06-04": "GREEN:0 GREEN:0 GREEN:0 GREEN:0",
    "LS2-B-09-06": "GREEN:0 GREEN:0 GREEN:0 YELLOW:1",
    "LS2-B-07-03": "YELLOW:0 YELLOW:0 YELLOW:1 RED:2",
    "LS2-A-10-05": "GREEN:0 GREEN:0 GREEN:0 GREEN:0",
    "LS2-B-03-12": "GREEN:0 GREEN:0 AMBER:0 AMBER:0",
    "LS2-A-01-02": "YELLOW:1 RED:2 RED:3 RED:4",
  };
  for (const seed of TENANTS) {
    it(seed.unit, () => {
      const rows = toSeedRows(seed);
      const now = classifyHistory(rows.quarters, rows.members).map((s) => `${s.flag}:${s.quartersOverLimit}`).join(" ");
      expect(now).toBe(BEFORE[seed.unit]);
    });
  }
  it("the demo still has at least one tenant turning Amber and one turning Red in Q4 (BRIEF, Done means)", () => {
    const q3q4 = TENANTS.map((t) => classifyHistory(toSeedRows(t).quarters, toSeedRows(t).members).slice(2).map((s) => s.flag));
    expect(q3q4.some(([a, b]) => a !== "AMBER" && b === "AMBER")).toBe(true);
    expect(q3q4.some(([a, b]) => a !== "RED" && b === "RED")).toBe(true);
  });
});

// Each config version is pinned to a fingerprint of the policy numbers. Changing a number changes the
// fingerprint, so the test fails until a NEW version is added below and set in thresholds.ts. Never
// edit an existing line: snapshots already stored carry those versions.
const VERSION_FINGERPRINTS: Record<string, string> = {
  "2026-12-03.1-placeholder": "750a8be1892ca19c",
};

function fingerprint(value: unknown): string {
  const stable = (v: unknown): unknown =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
      : v;
  return createHash("sha256").update(JSON.stringify(stable(value))).digest("hex").slice(0, 16);
}

describe("config version", () => {
  it("changes whenever a policy number changes", () => {
    // If this fails, you changed a number in src/config/thresholds.ts: bump CONFIG_VERSION there and
    // add a new line to VERSION_FINGERPRINTS with the fingerprint shown in the failure.
    expect({ version: CONFIG_VERSION, fingerprint: fingerprint(POLICY) }).toEqual({
      version: CONFIG_VERSION,
      fingerprint: VERSION_FINGERPRINTS[CONFIG_VERSION],
    });
  });
  it("lists the numbers it covers", () => {
    expect(POLICY).toEqual({
      B40_PCHI_LIMIT_SEN: 100_000,
      YELLOW_BAND_PERCENT: 10,
      RED_CONSECUTIVE_QUARTERS: 2,
      ARREARS_MIN_MONTHS: 1,
      MEMBER_WEIGHT_TENTHS: { HEAD: 10, SPOUSE: 7, ADULT: 7, CHILD: 5 },
      EKASIH_WEIGHT_TENTHS: { NONE: 0, MISKIN: 5, MISKIN_TEGAR: 10 },
      OKU_WEIGHT_TENTHS: 5,
    });
  });
  it("formats money from sen, keeping the sign", () => {
    expect([formatSen(73_846), formatSen(100_000), formatSen(-50), formatSen(0)]).toEqual(["RM 738.46", "RM 1,000", "−RM 0.50", "RM 0"]);
  });
  it("is stamped on every computed quarter", () => {
    const s = classifyQuarter(q("2026-Q1", 50_000), single, 0);
    expect(s.configVersion).toBe(CONFIG_VERSION);
  });
});
