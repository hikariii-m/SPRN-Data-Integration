import { describe, expect, it } from "vitest";
import { classify, classifyHistory, computePchi, type EngineConfig } from "@/lib/statusEngine";

// One test per precedence rule (architecture.md §5), plus the edges.
const cfg: EngineConfig = { limit: 1000, band: 0.1, redQuarters: 2, arrearsMinMonths: 1 };

describe("classify", () => {
  it("1. arrears and over the limit → PURPLE", () => {
    expect(classify(1500, 3, 1, cfg).flag).toBe("PURPLE");
  });
  it("1. PURPLE wins over RED and notes it", () => {
    const r = classify(1500, 3, 2, cfg);
    expect(r.flag).toBe("PURPLE");
    expect(r.reasons.join(" ")).toMatch(/Also meets Red/);
  });
  it("2. arrears and at/under the limit → AMBER", () => {
    expect(classify(600, 2, 0, cfg).flag).toBe("AMBER");
    expect(classify(1000, 1, 0, cfg).flag).toBe("AMBER");
  });
  it("3. over the limit for 2 quarters, no arrears → RED", () => {
    expect(classify(1200, 0, 2, cfg).flag).toBe("RED");
  });
  it("4. over the limit for 1 quarter → YELLOW (not yet Red)", () => {
    expect(classify(1600, 0, 1, cfg).flag).toBe("YELLOW");
  });
  it("4. within ±10% of the limit → YELLOW, at both band edges", () => {
    expect(classify(900, 0, 0, cfg).flag).toBe("YELLOW");
    expect(classify(1000, 0, 0, cfg).flag).toBe("YELLOW");
  });
  it("5. just below the band, no arrears → GREEN", () => {
    expect(classify(899, 0, 0, cfg).flag).toBe("GREEN");
  });
});

describe("computePchi", () => {
  it("divides income by adjusted size plus vulnerability weight", () => {
    expect(computePchi(2754, 3.2, 1.0)).toBe(656);
  });
  it("refuses a zero denominator", () => {
    expect(() => computePchi(1000, 0, 0)).toThrow();
  });
});

describe("classifyHistory", () => {
  it("turns Red only on the second consecutive quarter over the limit", () => {
    const quarters = [2650, 5076, 5279].map((incomeRM, i) => ({
      quarter: `Q${i + 1}`, incomeRM, arrearsRM: 0, arrearsMonths: 0,
    }));
    expect(classifyHistory(quarters, 2.7, 0, cfg).map((s) => s.flag)).toEqual(["YELLOW", "YELLOW", "RED"]);
  });
  it("resets the streak when a quarter drops back under the limit", () => {
    const quarters = [1200, 800, 1200].map((incomeRM, i) => ({
      quarter: `Q${i + 1}`, incomeRM, arrearsRM: 0, arrearsMonths: 0,
    }));
    expect(classifyHistory(quarters, 1, 0, cfg).map((s) => s.quartersOverLimit)).toEqual([1, 0, 1]);
  });
});
