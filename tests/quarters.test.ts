// Ticket 3: quarter_inputs, sync_runs, flag_snapshots and current_flags, on
// PGlite with the generated migrations.

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CONFIG_VERSION } from "@/config/thresholds";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import * as schema from "@/db/schema";
import { seedDatabase, snapshotRow } from "@/db/seed";
import { loadTenantData } from "@/db/tenants";
import { buildHistory } from "@/lib/history";
import { classifyQuarter } from "@/lib/statusEngine";
import { flagSnapshots } from "@/db/schema";

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  db = pg as unknown as Db;
  await seedDatabase(db, TENANTS, PAST_AUDIT, SEEDED_SYNCS);
});

afterAll(async () => {
  await client.close();
});

async function asApp<T>(fn: () => Promise<T>): Promise<T> {
  await client.exec("SET ROLE sprn_app");
  try {
    return await fn();
  } finally {
    await client.exec("RESET ROLE");
  }
}

/** Drizzle wraps database errors ("Failed query: …"); the constraint name is on the cause. */
async function refused(p: Promise<unknown>, pattern: RegExp) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err, "expected the database to refuse").toBeDefined();
  const e = err as { message?: string; cause?: { message?: string } };
  expect(`${e.message ?? ""} ${e.cause?.message ?? ""}`).toMatch(pattern);
}

const one = async <T>(sql: string, params: unknown[] = []) => (await client.query<T>(sql, params)).rows[0];
const tenantId = async (code: string) =>
  (await one<{ id: string }>("SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = $1", [code])).id;
const runId = async (quarter: string) => (await one<{ id: string }>("SELECT id FROM sync_runs WHERE quarter = $1", [quarter])).id;

describe("seed", () => {
  it("stores four quarters of inputs per tenant, in sen", async () => {
    expect((await one<{ n: number }>("SELECT count(*)::int AS n FROM quarter_inputs")).n).toBe(48);
    const q4 = await one<{ income_sen: number; arrears_sen: number; arrears_months: number; ekasih: string }>(
      `SELECT income_sen, arrears_sen, arrears_months, ekasih FROM quarter_inputs q
         JOIN tenants t ON t.id = q.tenant_id JOIN units u ON u.id = t.unit_id
        WHERE u.code = 'LS2-A-03-07' AND q.quarter = '2026-Q4'`,
    );
    expect(q4).toEqual({ income_sen: 275_400, arrears_sen: 49_600, arrears_months: 4, ekasih: "MISKIN" });
  });

  it("records Q1 to Q3 as synced by the officer, and leaves Q4 for the live sync", async () => {
    const runs = await client.query<{ quarter: string; run_by_role: string }>("SELECT quarter, run_by_role FROM sync_runs ORDER BY quarter");
    expect(runs.rows).toEqual(SEEDED_SYNCS.map((s) => ({ quarter: s.quarter, run_by_role: "OFFICER" })));
    expect((await one<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots")).n).toBe(36);
    expect((await one<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots WHERE quarter = '2026-Q4'")).n).toBe(0);
  });

  it("stores each snapshot's inputs, rule and result, with reason codes", async () => {
    const s = await one<Record<string, unknown>>(
      `SELECT s.income_sen, s.adjusted_size_tenths, s.vulnerability_tenths, s.adults, s.children, s.oku_members,
              s.limit_sen, s.config_version, s.pchi_sen, s.quarters_over_limit, s.flag, s.reasons
         FROM flag_snapshots s JOIN tenants t ON t.id = s.tenant_id JOIN units u ON u.id = t.unit_id
        WHERE u.code = 'LS2-A-03-07' AND s.quarter = '2026-Q3'`,
    );
    expect(s).toEqual({
      income_sen: 290_000,
      adjusted_size_tenths: 32, // head 1.0 + spouse 0.7 + three children 0.5 each
      vulnerability_tenths: 10, // miskin 0.5 + one OKU 0.5
      adults: 2,
      children: 3,
      oku_members: 1,
      limit_sen: 100_000,
      config_version: CONFIG_VERSION,
      pchi_sen: 69_048, // RM 2,900 ÷ (3.2 + 1.0) = RM 690.476…
      quarters_over_limit: 0,
      flag: "GREEN",
      reasons: [{ code: "BELOW_LIMIT", pchiSen: 69_048, limitSen: 100_000 }],
    });
  });

  it("does nothing the second time", async () => {
    expect(await seedDatabase(db, TENANTS, PAST_AUDIT, SEEDED_SYNCS)).toEqual({ tenants: 0, quarterInputs: 0, snapshots: 0, auditEntries: 0 });
  });
});

describe("current_flags", () => {
  it("gives each tenant's latest stored snapshot, readable by the app role", async () => {
    const rows = await asApp(async () => (await client.query<{ quarter: string; engine_flag: string; display_flag: string }>("SELECT quarter, engine_flag, display_flag FROM current_flags")).rows);
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((r) => r.quarter))).toEqual(new Set(["2026-Q3"]));
    for (const r of rows) expect(r.display_flag).toBe(r.engine_flag); // overrides arrive in ticket 7
  });
});

describe("the pages' history", () => {
  it("shows Q1–Q3 as stored and Q4 computed on read, with the flags the demo expects", async () => {
    const data = await asApp(() => loadTenantData(db));
    const byUnit = Object.fromEntries(data.map((t) => [t.profile.unit, buildHistory(t.profile.members, t.inputs, t.snapshots)]));
    expect(byUnit["LS2-A-03-07"].map((s) => [s.quarter, s.flag, s.stored])).toEqual([
      ["2026-Q1", "GREEN", true],
      ["2026-Q2", "GREEN", true],
      ["2026-Q3", "GREEN", true],
      ["2026-Q4", "AMBER", false], // turns Amber in the demo
    ]);
    expect(byUnit["LS2-A-08-14"].map((s) => s.flag)).toEqual(["YELLOW", "YELLOW", "YELLOW", "RED"]); // turns Red
  });
});

describe("the app role", () => {
  it("can add inputs, a sync run and snapshots (what the sync will do), inside a transaction", async () => {
    const tid = await tenantId("LS2-A-10-05");
    await asApp(async () => {
      await client.exec("BEGIN");
      await client.query("INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) VALUES ($1, '2027-Q1', 150000, 'MISKIN', 0, 0)", [tid]);
      const run = await one<{ id: string }>("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2027-Q1', 'OFFICER') RETURNING id");
      const snap = classifyQuarter({ quarter: "2027-Q1", incomeSen: 150_000, ekasih: "MISKIN", arrearsSen: 0, arrearsMonths: 0 }, [{ role: "HEAD", oku: false }], 0);
      await db.insert(flagSnapshots).values(snapshotRow(snap, tid, run.id));
      expect((await one<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots WHERE quarter = '2027-Q1'")).n).toBe(1);
      // current_flags now picks the newer quarter for this tenant, across the year end; others stay on Q3.
      const latest = await client.query<{ quarter: string; tenant_id: string }>("SELECT quarter, tenant_id FROM current_flags");
      expect(latest.rows.find((r) => r.tenant_id === tid)?.quarter).toBe("2027-Q1");
      expect(latest.rows.filter((r) => r.tenant_id !== tid).every((r) => r.quarter === "2026-Q3")).toBe(true);
      await client.exec("ROLLBACK");
    });
  });

  it("cannot change or remove inputs, sync runs or snapshots", async () => {
    await asApp(async () => {
      for (const table of ["quarter_inputs", "sync_runs", "flag_snapshots"]) {
        await expect(client.query(`UPDATE ${table} SET created_at = now()`)).rejects.toThrow(/permission denied/);
        await expect(client.query(`DELETE FROM ${table}`)).rejects.toThrow(/permission denied/);
        await expect(client.query(`TRUNCATE ${table}`)).rejects.toThrow(/permission denied/);
      }
      await expect(client.query("DROP VIEW current_flags")).rejects.toThrow(/must be owner/);
    });
  });
});

describe("the database refuses", () => {
  it("syncing the same quarter twice", async () => {
    await expect(client.query("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2026-Q1', 'OFFICER')")).rejects.toThrow(/sync_runs_scheme_quarter/);
  });
  it("a sync run by anyone but the officer", async () => {
    await expect(client.query("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2027-Q2', 'MANAGER')")).rejects.toThrow(/sync_runs_run_by_officer/);
  });
  it("a second input for the same tenant and quarter, a bad quarter, negative money or an unknown eKasih status", async () => {
    const tid = await tenantId("LS2-A-10-05");
    const ins = (quarter: string, income: number, ekasih = "NONE") =>
      client.query("INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) VALUES ($1, $2, $3, $4, 0, 0)", [tid, quarter, income, ekasih]);
    await expect(ins("2026-Q1", 100)).rejects.toThrow(/quarter_inputs_tenant_quarter/);
    await expect(ins("2026-Q5", 100)).rejects.toThrow(/quarter_inputs_quarter/);
    await expect(ins("2027-Q3", -1)).rejects.toThrow(/quarter_inputs_amounts_nonneg/);
    await expect(ins("2027-Q3", 100, "RICH")).rejects.toThrow(/quarter_inputs_ekasih/);
  });

  describe("a snapshot", () => {
    const base = async (overrides: Record<string, unknown> = {}) => {
      const tid = await tenantId("LS2-A-10-05");
      const snap = classifyQuarter({ quarter: "2026-Q4", incomeSen: 150_000, ekasih: "MISKIN", arrearsSen: 0, arrearsMonths: 0 }, [{ role: "HEAD", oku: false }], 0);
      return { ...snapshotRow(snap, tid, await runId("2026-Q3")), ...overrides };
    };
    it("whose quarter is not its sync run's quarter", async () => {
      await refused(db.insert(flagSnapshots).values(await base()), /flag_snapshots_sync_run_quarter_fk/);
    });
    it("for a quarter that already has one", async () => {
      const row = await base({ quarter: "2026-Q3", syncRunId: await runId("2026-Q3") });
      await refused(db.insert(flagSnapshots).values(row), /flag_snapshots_tenant_quarter/);
    });
    it("for a quarter with no stored inputs, even with a matching sync run", async () => {
      await client.exec("BEGIN");
      await client.query("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2027-Q4', 'OFFICER')");
      const row = await base({ quarter: "2027-Q4", syncRunId: await runId("2027-Q4") });
      await refused(db.insert(flagSnapshots).values(row), /flag_snapshots_input_fk/);
      await client.exec("ROLLBACK");
    });
    it("with no reasons, reasons that are not a list, or an IC-shaped number in them", async () => {
      const ic = "0".repeat(12); // built at run time; no IC-shaped literal in the repo
      const tid = await tenantId("LS2-A-10-05");
      const raw = (reasons: string) =>
        client.query(
          `INSERT INTO flag_snapshots (tenant_id, quarter, sync_run_id, income_sen, adjusted_size_tenths, vulnerability_tenths, arrears_months,
             adults, children, oku_members, limit_sen, config_version, pchi_sen, quarters_over_limit, flag, reasons)
           VALUES ($1, '2026-Q1', $2, 0, 10, 0, 0, 1, 0, 0, 100000, 'v', 0, 0, 'GREEN', $3::jsonb)`,
          [tid, "00000000-0000-4000-8000-000000000000", reasons],
        );
      await expect(raw("[]")).rejects.toThrow(/flag_snapshots_reasons_array/);
      await expect(raw('{"code":"BELOW_LIMIT"}')).rejects.toThrow(/flag_snapshots_reasons_array/);
      await expect(raw(`[{"code":"BELOW_LIMIT","note":"${ic}"}]`)).rejects.toThrow(/flag_snapshots_reasons_no_ic/);
    });
    it("with an unknown flag, a zero household or a blank config version", async () => {
      await refused(db.insert(flagSnapshots).values(await base({ flag: "BLUE" as "GREEN" })), /flag_snapshots_flag/);
      await refused(db.insert(flagSnapshots).values(await base({ adjustedSizeTenths: 0 })), /flag_snapshots_numbers/);
      await refused(db.insert(flagSnapshots).values(await base({ configVersion: "" })), /flag_snapshots_config_version/);
    });
  });
});
