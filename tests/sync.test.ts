// Ticket 4: the Sync button's transaction, run as sprn_app on PGlite with the
// generated migrations and the demo seed (Q1–Q3 synced, Q4 inputs waiting).

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { alertsFor, runSync } from "@/db/sync";
import { loadOpenAlerts, loadSyncInfo } from "@/db/syncInfo";
import { classifyQuarter } from "@/lib/statusEngine";
import type { SnapshotValues } from "@/types/sprn";

const open: PGlite[] = [];
afterEach(async () => {
  while (open.length) await open.pop()!.close();
});

/** A freshly migrated and seeded database; `client` is left as sprn_app unless `asOwner`. */
async function fresh(opts: { asOwner?: boolean; prepare?: (c: PGlite) => Promise<void> } = {}) {
  const client = new PGlite();
  open.push(client);
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  const db = pg as unknown as Db;
  await seedDatabase(db, TENANTS, PAST_AUDIT, SEEDED_SYNCS);
  if (opts.prepare) await opts.prepare(client);
  if (!opts.asOwner) await client.exec("SET ROLE sprn_app");
  const q = async <T>(sql: string, params: unknown[] = []) => (await client.query<T>(sql, params)).rows;
  return { client, db, q };
}

describe("runSync, as the app role", () => {
  it("syncs Q4: 12 snapshots, the flag changes and alerts, audit entries, a finished run", async () => {
    const { db, q } = await fresh();
    const result = await runSync(db);
    expect(result).toMatchObject({ status: "synced", quarter: "2026-Q4", previousQuarter: "2026-Q3", flagChanges: 6, alertsRaised: 4 });

    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots WHERE quarter = '2026-Q4'"))[0].n).toBe(12);
    const flags = await q<{ code: string; flag: string }>(
      `SELECT u.code, s.flag FROM flag_snapshots s JOIN tenants t ON t.id = s.tenant_id JOIN units u ON u.id = t.unit_id
        WHERE s.quarter = '2026-Q4' ORDER BY u.code`,
    );
    expect(Object.fromEntries(flags.map((f) => [f.code, f.flag]))).toMatchObject({
      "LS2-A-03-07": "AMBER", // turns Amber (BRIEF, Done means)
      "LS2-A-08-14": "RED", // turns Red
      "LS2-B-07-03": "RED",
      "LS2-B-02-11": "GREEN",
    });

    const alerts = await loadOpenAlerts(db);
    expect(alerts.map((a) => [a.unitCode, a.kind]).sort()).toEqual([
      ["LS2-A-08-14", "RED_TRANSITION"],
      ["LS2-A-12-01", "ARREARS_ESCALATION"], // Amber, arrears rising two quarters running (decision C)
      ["LS2-B-07-03", "RED_TRANSITION"],
      ["LS2-B-11-02", "ARREARS_ESCALATION"], // Purple, arrears rising
    ]);

    const audit = await q<{ action: string; actor_role: string; entity_type: string | null; detail: unknown }>(
      "SELECT action, actor_role, entity_type, detail FROM audit_log WHERE at > '2026-12-31' OR id > 3 ORDER BY id",
    );
    expect(audit.filter((a) => a.action === "FLAG_CHANGED")).toHaveLength(6);
    expect(audit.filter((a) => a.action === "ALERT_RAISED")).toHaveLength(4);
    expect(audit.at(-1)).toEqual({
      action: "SYNC_COMPLETED",
      actor_role: "SYSTEM",
      entity_type: "sync_runs",
      detail: { from: "2026-Q3", to: "2026-Q4", flagChanges: 6, alertsRaised: 4 },
    });

    const info = await loadSyncInfo(db);
    expect(info.latest?.quarter).toBe("2026-Q4");
    expect(info.previousQuarter).toBe("2026-Q3");
    const run = await q<{ ok: boolean }>("SELECT finished_at >= started_at AS ok FROM sync_runs WHERE quarter = '2026-Q4'");
    expect(run[0].ok).toBe(true);
  });

  it("refuses to run the same quarter twice: a second press finds nothing new", async () => {
    const { db, q } = await fresh();
    await runSync(db);
    const again = await runSync(db);
    expect(again).toMatchObject({ status: "nothing_to_sync", lastQuarter: "2026-Q4" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM sync_runs"))[0].n).toBe(4);
  });

  it("loses a race cleanly: if another sync claimed the quarter first, nothing is saved twice", async () => {
    const { db, q } = await fresh();
    await runSync(db);
    const before = (await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log"))[0].n;
    const lost = await runSync(db, undefined, { quarter: "2026-Q4" }); // as if both had chosen Q4
    expect(lost).toMatchObject({ status: "already_synced", quarter: "2026-Q4" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log"))[0].n).toBe(before);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots WHERE quarter = '2026-Q4'"))[0].n).toBe(12);
  });

  it("saves nothing at all if any tenant fails part-way", async () => {
    // A household with no members cannot be computed (zero denominator).
    const { db, q } = await fresh({
      prepare: (c) =>
        c.exec(`DELETE FROM household_members WHERE tenant_id = (SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-03-12')`).then(() => undefined),
    });
    await expect(runSync(db)).rejects.toThrow();
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM sync_runs WHERE quarter = '2026-Q4'"))[0].n).toBe(0);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM flag_snapshots WHERE quarter = '2026-Q4'"))[0].n).toBe(0);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM manager_alerts"))[0].n).toBe(0);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log"))[0].n).toBe(3);
  });

  it("refuses a quarter with agency data missing for some units, and saves nothing", async () => {
    const { db, q } = await fresh({
      prepare: (c) => c.exec("DELETE FROM quarter_inputs WHERE ctid IN (SELECT ctid FROM quarter_inputs WHERE quarter = '2026-Q4' LIMIT 1)").then(() => undefined),
    });
    expect(await runSync(db)).toEqual({ status: "incomplete", quarter: "2026-Q4", missing: 1 });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM sync_runs"))[0].n).toBe(3);
  });

  it("finds nothing to sync on an empty database (production today)", async () => {
    const client = new PGlite();
    open.push(client);
    const pg = drizzle(client, { schema });
    await migrate(pg, { migrationsFolder: "drizzle" });
    await client.exec("SET ROLE sprn_app");
    expect(await runSync(pg as unknown as Db)).toEqual({ status: "nothing_to_sync", lastQuarter: null, lastFinishedAt: null });
  });
});

describe("a sync run once written", () => {
  it("can have finished_at set once, by the app role, and nothing else changed", async () => {
    const { client } = await fresh();
    await client.exec("BEGIN");
    await client.query("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2027-Q1', 'OFFICER')");
    await client.query("UPDATE sync_runs SET finished_at = clock_timestamp() WHERE quarter = '2027-Q1'");
    await expect(client.query("UPDATE sync_runs SET finished_at = clock_timestamp() WHERE quarter = '2027-Q1'")).rejects.toThrow(/already finished/);
    await client.exec("ROLLBACK");
    await expect(client.query("UPDATE sync_runs SET quarter = '2030-Q1' WHERE quarter = '2026-Q1'")).rejects.toThrow(/permission denied/);
    await expect(client.query("DELETE FROM sync_runs")).rejects.toThrow(/permission denied/);
  });

  it("cannot be re-finished or rewritten even by the owner", async () => {
    const { client } = await fresh({ asOwner: true });
    await expect(client.query("UPDATE sync_runs SET finished_at = now() WHERE quarter = '2026-Q1'")).rejects.toThrow(/already finished/);
    await client.exec("BEGIN");
    await client.query("INSERT INTO sync_runs (quarter, run_by_role) VALUES ('2027-Q1', 'OFFICER')");
    await expect(client.query("UPDATE sync_runs SET quarter = '2027-Q2' WHERE quarter = '2027-Q1'")).rejects.toThrow(/only finished_at/);
    await client.exec("ROLLBACK");
  });
});

describe("manager_alerts", () => {
  it("cannot be removed, or have anything but its decision changed, by the app role", async () => {
    const { db, client } = await fresh();
    await runSync(db);
    await expect(client.query("UPDATE manager_alerts SET kind = 'RED_TRANSITION'")).rejects.toThrow(/permission denied/);
    await expect(client.query("DELETE FROM manager_alerts")).rejects.toThrow(/permission denied/);
  });

  it("refuses a duplicate, an unknown kind, an alert without a stored snapshot, or a decision without a Manager", async () => {
    const { db, client } = await fresh();
    await runSync(db);
    const tid = (await client.query<{ id: string }>("SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-A-08-14'")).rows[0].id;
    const ins = (kind: string, quarter = "2026-Q4") =>
      client.query("INSERT INTO manager_alerts (tenant_id, quarter, kind) VALUES ($1, $2, $3)", [tid, quarter, kind]);
    await expect(ins("RED_TRANSITION")).rejects.toThrow(/manager_alerts_sync_unique/);
    await expect(ins("SOMETHING_ELSE")).rejects.toThrow(/manager_alerts_kind/);
    await expect(ins("ARREARS_ESCALATION", "2027-Q1")).rejects.toThrow(/manager_alerts_snapshot_fk/);
    await client.exec("RESET ROLE");
    await expect(
      client.query("INSERT INTO manager_alerts (tenant_id, quarter, kind, status) VALUES ($1, '2026-Q3', 'ARREARS_ESCALATION', 'APPROVED')", [tid]),
    ).rejects.toThrow(/manager_alerts_decision/);
    await expect(
      client.query("INSERT INTO manager_alerts (tenant_id, quarter, kind, status, decided_role, decided_at) VALUES ($1, '2026-Q3', 'ARREARS_ESCALATION', 'REJECTED', 'MANAGER', now())", [tid]),
    ).rejects.toThrow(/manager_alerts_reject_comment/);
  });
});

describe("alertsFor", () => {
  const snap = (flag: SnapshotValues["flag"]) => ({ ...classifyQuarter({ quarter: "2026-Q4", incomeSen: 0, ekasih: "NONE", arrearsSen: 0, arrearsMonths: 0 }, [{ role: "HEAD", oku: false }], 0), flag });
  it("raises a Red transition only on turning Red", () => {
    expect(alertsFor(snap("RED"), snap("YELLOW"), null)).toEqual(["RED_TRANSITION"]);
    expect(alertsFor(snap("RED"), snap("RED"), null)).toEqual([]);
  });
  it("raises an arrears escalation on turning Purple, or on arrears rising two quarters running", () => {
    expect(alertsFor(snap("PURPLE"), snap("AMBER"), [0, 0, 1])).toEqual(["ARREARS_ESCALATION"]);
    expect(alertsFor(snap("PURPLE"), snap("PURPLE"), [1, 1, 2])).toEqual([]);
    expect(alertsFor(snap("AMBER"), snap("AMBER"), [0, 1, 2])).toEqual(["ARREARS_ESCALATION"]);
    expect(alertsFor(snap("AMBER"), snap("AMBER"), [0, 2, 2])).toEqual([]);
    expect(alertsFor(snap("AMBER"), snap("AMBER"), null)).toEqual([]); // fewer than three consecutive quarters
  });
});
