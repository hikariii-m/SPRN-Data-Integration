// Ticket 10: a failed page read logs only the safe description (never the SQL
// or its values) and hands the page a plain error with nothing attached.

import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock("@/db/client", () => ({
  getDb: () => {
    if (state.fail) throw state.fail;
    throw new Error("no database in this test");
  },
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

/** What drizzle throws: the query and its values in the message, the driver error as the cause. */
function drizzleError() {
  const cause = Object.assign(new Error('relation "audit_log" does not exist'), { code: "42P01" });
  return new Error('Failed query: select * from tenants where name = $1\nparams: Nor Azlina bt Ismail', { cause });
}

describe("page reads (decision A)", () => {
  it("log code and message only, and throw a plain error without the database error", async () => {
    const { getAuditLog, safeRead } = await import("@/lib/records");
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
    try {
      state.fail = drizzleError();
      const thrown = (await getAuditLog().then(() => null, (e: unknown) => e)) as Error;
      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toBe("Page data could not be read (audit log).");
      expect(thrown.cause).toBeUndefined();
      expect(logged.join("\n")).toMatch(/\[read\] audit log failed: .*code=42P01/);
      for (const text of [logged.join("\n"), thrown.message, String(thrown.stack)]) {
        expect(text).not.toMatch(/Nor Azlina|params|select \*/);
      }
      expect(await safeRead("ok", async () => 42)).toBe(42); // a read that works is untouched
    } finally {
      state.fail = null;
      spy.mockRestore();
    }
  });
});

describe("every page read goes through safeRead", () => {
  it("records.ts calls no database loader outside safeRead", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/records.ts", "utf8");
    const calls = src.match(/load[A-Za-z]+\(getDb\(\)/g) ?? [];
    const wrapped = src.match(/safeRead\("[^"]+", \(\) => load[A-Za-z]+\(getDb\(\)/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    expect(wrapped.length).toBe(calls.length);
  });
});
