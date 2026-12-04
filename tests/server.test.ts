// Ticket 4 review: the server action's outcomes, the read side the pages use,
// the dashboard notice lookup, and unique-violation detection for both driver
// error shapes. getDb() is pointed at a PGlite database acting as sprn_app.

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { isUniqueViolation } from "@/db/sync";
import { syncNotice } from "@/lib/syncNotice";

const state: { db: Db | null; client: PGlite | null; fail: boolean } = { db: null, client: null, fail: false };

vi.mock("@/db/client", () => ({
  getDb: () => {
    if (state.fail) throw new Error("database unreachable");
    return state.db;
  },
}));
const redirects: string[] = [];
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    redirects.push(to);
    throw new Error(`NEXT_REDIRECT ${to}`); // like Next.js: redirect() never returns
  },
}));
const revalidated: string[] = [];
const acting = vi.hoisted(() => ({ role: "OFFICER" as "OFFICER" | "MANAGER", lang: "en" as "en" | "ms" }));
vi.mock("@/lib/session", () => ({ getRole: async () => acting.role, getLang: async () => acting.lang }));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidated.push(p) }));
// React's request cache would keep the first test's records for the whole file.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

async function freshDb() {
  await state.client?.close();
  const client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  await seedDatabase(pg as unknown as Db, TENANTS, PAST_AUDIT, SEEDED_SYNCS);
  await client.exec("SET ROLE sprn_app");
  state.client = client;
  state.db = pg as unknown as Db;
}

beforeEach(async () => {
  redirects.length = 0;
  revalidated.length = 0;
  state.fail = false;
  await freshDb();
});
afterAll(async () => {
  await state.client?.close();
});

const action = async () => {
  const { runSyncAction } = await import("@/app/sync/actions");
  await expect(runSyncAction()).rejects.toThrow(/NEXT_REDIRECT/);
  return redirects.at(-1);
};

describe("runSyncAction", () => {
  it("sends a successful sync to the results page, refreshing every page", async () => {
    expect(await action()).toBe("/sync?done=1");
    expect(revalidated).toEqual(["/"]);
  });
  it("sends a second press back to the dashboard with 'nothing to sync'", async () => {
    await action();
    expect(await action()).toBe("/?sync=nothing_to_sync");
  });
  it("sends a failure to the dashboard with a generic error, and logs it", async () => {
    state.fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await action()).toBe("/?sync=error");
    expect(log).toHaveBeenCalledWith("[sync] failed:", expect.stringContaining("database unreachable"));
    log.mockRestore();
  });
});

describe("what the pages read", () => {
  it("before the sync: Q3 for everyone, no sync alerts, overrides hidden", async () => {
    const { getAlerts, getRecords, getSyncInfo } = await import("@/lib/records");
    const records = await getRecords();
    expect(records).toHaveLength(12);
    expect(new Set(records.map((r) => r.current.quarter))).toEqual(new Set(["2026-Q3"]));
    expect(records.every((r) => r.current.stored)).toBe(true);
    expect((await getSyncInfo()).latest?.quarter).toBe("2026-Q3");
    expect(await getAlerts()).toEqual([]);
  });

  it("after the sync: Q4 and its four alerts (no made-up override requests)", async () => {
    await action();
    const { getAlerts, getRecords, getSyncAlerts } = await import("@/lib/records");
    expect(new Set((await getRecords()).map((r) => r.current.quarter))).toEqual(new Set(["2026-Q4"]));
    const alerts = await getAlerts();
    expect(alerts).toHaveLength(4);
    expect(alerts.some((a) => a.kind === "OVERRIDE_APPROVAL")).toBe(false);
    expect((await getSyncAlerts("2026-Q4")).map((a) => a.tenantId).sort()).toEqual(["ls2-a-08-14", "ls2-a-12-01", "ls2-b-07-03", "ls2-b-11-02"]);
    expect(await getSyncAlerts("2026-Q3")).toEqual([]);
    const faizal = alerts.find((a) => a.tenantId === "ls2-a-12-01")!;
    expect(faizal.summary).toMatch(/rising two quarters running, now 2 months \(RM 248\)/);
  });

  it("leaves out a tenant who has never been synced, instead of failing every page", async () => {
    await state.client!.exec("RESET ROLE");
    await state.client!.exec(`
      INSERT INTO units (code, block, floor, monthly_rent_sen) VALUES ('LS2-A-02-01', 'A', 2, 12400);
      INSERT INTO tenants (unit_id, name, ic_ref, lease_start, declared_income_sen, declared_household_size)
        SELECT id, 'New Tenant', 'SYN-0201-xxxx', '2026-11-01', 150000, 1 FROM units WHERE code = 'LS2-A-02-01';`);
    await state.client!.exec("SET ROLE sprn_app");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getRecords } = await import("@/lib/records");
    expect(await getRecords()).toHaveLength(12);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("LS2-A-02-01"));
    warn.mockRestore();
  });

  it("shows the sync in the audit log, summary first", async () => {
    await action();
    const { getAuditLog } = await import("@/lib/records");
    const log = await getAuditLog();
    expect(log[0]).toMatchObject({ actor: "System", action: "SYNC_COMPLETED", detail: "Quarterly MyGDX sync 2026-Q3 → 2026-Q4: 6 flag changes, 4 alerts raised." });
  });
});

describe("dashboard notice", () => {
  it("knows its four result codes", () => {
    for (const code of ["nothing_to_sync", "already_synced", "incomplete", "error"]) expect(syncNotice(code)).toBeDefined();
  });
  it("ignores anything else from the URL, including Object.prototype names", () => {
    for (const code of ["constructor", "toString", "__proto__", "hasOwnProperty", "", undefined, "synced"]) {
      expect(syncNotice(code)).toBeUndefined();
    }
  });
});

describe("isUniqueViolation", () => {
  const pg = { code: "23505", constraint: "sync_runs_scheme_quarter", message: "duplicate key value violates unique constraint" };
  it("recognises a node-postgres / Neon error, bare or wrapped by drizzle", () => {
    expect(isUniqueViolation(pg, "sync_runs_scheme_quarter")).toBe(true);
    expect(isUniqueViolation({ message: "Failed query: insert …", cause: pg }, "sync_runs_scheme_quarter")).toBe(true);
  });
  it("recognises the constraint from the message when the driver gives no field", () => {
    expect(isUniqueViolation({ code: "23505", message: 'duplicate key value violates unique constraint "sync_runs_scheme_quarter"' }, "sync_runs_scheme_quarter")).toBe(true);
  });
  it("ignores other constraints and other errors", () => {
    expect(isUniqueViolation({ ...pg, constraint: "flag_snapshots_tenant_quarter", message: "x" }, "sync_runs_scheme_quarter")).toBe(false);
    expect(isUniqueViolation({ code: "23503", constraint: "sync_runs_scheme_quarter" }, "sync_runs_scheme_quarter")).toBe(false);
    expect(isUniqueViolation(new Error("boom"), "sync_runs_scheme_quarter")).toBe(false);
    expect(isUniqueViolation(undefined, "sync_runs_scheme_quarter")).toBe(false);
  });
});

describe("the sync is the Officer's (ticket 8)", () => {
  it("refuses the Housing Manager, saves nothing, and logs it", async () => {
    acting.role = "MANAGER";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await action()).toBe("/?sync=wrong_role");
      expect(warn).toHaveBeenCalledWith("[sync] refused: acting as MANAGER");
      expect((await state.client!.query<{ n: number }>("SELECT count(*)::int AS n FROM sync_runs")).rows[0].n).toBe(3);
      expect(syncNotice("wrong_role")?.text()).toMatch(/Switch to the Officer/);
    } finally {
      acting.role = "OFFICER";
      warn.mockRestore();
    }
  });
});
