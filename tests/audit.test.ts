// Ticket 2: the audit log is append-only for everyone, the app role may only
// add and read entries, detail is checked before writing and by the database,
// and the screen text is built from codes. PGlite, same migrations as Neon.

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAST_AUDIT, TENANTS } from "@/data/seed";
import { loadAuditLog, writeAudit } from "@/db/audit";
import type { Db } from "@/db/connect";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { describeAudit, formatAuditTime, mergeAuditEvents, type AuditEvent, type AuditInput } from "@/lib/audit";

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  db = pg as unknown as Db;
  await seedDatabase(db, TENANTS, PAST_AUDIT);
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

const tenantIdFor = async (code: string) =>
  (await client.query<{ id: string }>("SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = $1", [code])).rows[0].id;

describe("seed", () => {
  it("loads the 5 past entries with their Malaysia-time timestamps and units", async () => {
    const rows = await loadAuditLog(db);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => [r.action, r.unitCode])).toEqual([
      ["OVERRIDE_REQUESTED", "LS2-B-05-09"],
      ["OVERRIDE_REQUESTED", "LS2-B-09-06"],
      ["ALERT_APPROVED", "LS2-B-11-02"],
      ["REFERRAL_SUBMITTED", "LS2-A-12-01"],
      ["SYNC_COMPLETED", null],
    ]);
    expect(rows[4].at.toISOString()).toBe("2026-09-01T01:05:00.000Z");
    expect(formatAuditTime(rows[4].at)).toBe("Tue 1 Sep 2026, 09:05");
  });

  it("does not add them twice", async () => {
    expect(await seedDatabase(db, TENANTS, PAST_AUDIT)).toEqual({ tenants: 0, quarterInputs: 0, snapshots: 0, auditEntries: 0 });
  });

  it("contains no agency reply and no names, only roles", async () => {
    const res = await client.query<{ actor_role: string }>("SELECT DISTINCT actor_role FROM audit_log ORDER BY 1");
    expect(res.rows.map((r) => r.actor_role)).toEqual(["MANAGER", "OFFICER", "SYSTEM"]);
  });
});

describe("append-only, for everyone", () => {
  it("the owner cannot update, delete or truncate", async () => {
    await expect(client.query("UPDATE audit_log SET action = 'ALERT_REJECTED'")).rejects.toThrow(/append-only: UPDATE/);
    await expect(client.query("DELETE FROM audit_log")).rejects.toThrow(/append-only: DELETE/);
    await expect(client.query("TRUNCATE audit_log")).rejects.toThrow(/append-only: TRUNCATE/);
    const n = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM audit_log");
    expect(n.rows[0].n).toBe(5);
  });

  it("even a session in replica mode cannot delete (triggers fire ALWAYS)", async () => {
    await client.exec("SET session_replication_role = replica");
    try {
      await expect(client.query("DELETE FROM audit_log")).rejects.toThrow(/append-only: DELETE/);
      await expect(client.query("TRUNCATE audit_log")).rejects.toThrow(/append-only: TRUNCATE/);
    } finally {
      await client.exec("SET session_replication_role = origin");
    }
  });

  it("the app role cannot update, delete, truncate or disable the triggers", async () => {
    await asApp(async () => {
      await expect(client.query("UPDATE audit_log SET action = 'ALERT_REJECTED'")).rejects.toThrow(/permission denied/);
      await expect(client.query("DELETE FROM audit_log")).rejects.toThrow(/permission denied/);
      await expect(client.query("TRUNCATE audit_log")).rejects.toThrow(/permission denied/);
      await expect(client.query("ALTER TABLE audit_log DISABLE TRIGGER ALL")).rejects.toThrow(/must be owner/);
    });
  });

  it("the app role cannot choose an entry's id (the order cannot be faked)", async () => {
    await asApp(async () => {
      await expect(
        client.query("INSERT INTO audit_log (id, actor_role, action, detail) VALUES (1, 'SYSTEM', 'ALERT_RAISED', '{\"kind\":\"RED_TRANSITION\"}')"),
      ).rejects.toThrow(/GENERATED ALWAYS|cannot insert/i);
    });
  });
});

describe("writeAudit", () => {
  it("lets the app role add and read an entry, inside a transaction", async () => {
    const tenantId = await tenantIdFor("LS2-A-03-07");
    await asApp(async () => {
      await client.exec("BEGIN");
      const { id } = await writeAudit(db, {
        action: "REFERRAL_SUBMITTED",
        actorRole: "OFFICER",
        tenantId,
        detail: { agency: "EKASIH_JKM" },
      });
      expect(id).toBeGreaterThan(5);
      const mine = await loadAuditLog(db, { unitCode: "LS2-A-03-07" });
      expect(mine.map((r) => r.action)).toEqual(["REFERRAL_SUBMITTED"]);
      await client.exec("ROLLBACK");
    });
  });

  it("refuses detail that does not match the action, including free text", async () => {
    const bad = [
      { action: "REFERRAL_SUBMITTED", actorRole: "OFFICER", detail: { agency: "NOT_AN_AGENCY" } },
      { action: "REFERRAL_SUBMITTED", actorRole: "OFFICER", detail: { agency: "EKASIH_JKM", note: "free text" } },
      { action: "SYNC_COMPLETED", actorRole: "SYSTEM", detail: { from: "2026-Q3", to: "2026-Q4", flagChanges: -1, alertsRaised: 0 } },
      { action: "FLAG_CHANGED", actorRole: "SYSTEM", detail: { quarter: "Q4", from: "GREEN", to: "RED" } },
      { action: "ALERT_RAISED", actorRole: "TENANT", detail: { kind: "RED_TRANSITION" } },
      { action: "DELETED_EVERYTHING", actorRole: "SYSTEM", detail: {} },
      { action: "ALERT_RAISED", actorRole: "SYSTEM", detail: { kind: "RED_TRANSITION" }, entityType: "manager_alerts" },
      { action: "ALERT_RAISED", actorRole: "SYSTEM", detail: { kind: "RED_TRANSITION" }, entityType: "anything_else", entityId: "00000000-0000-4000-8000-000000000000" },
      { action: "SYNC_COMPLETED", actorRole: "SYSTEM", detail: { from: "2026-Q3", to: "2026-Q4", flagChanges: 1_000_001, alertsRaised: 0 } },
      { action: "ALERT_RAISED", actorRole: "SYSTEM", detail: { kind: "RED_TRANSITION" }, at: new Date("2000-01-01") },
    ];
    for (const input of bad) {
      await expect(writeAudit(db, input as unknown as AuditInput), JSON.stringify(input)).rejects.toThrow();
    }
  });
});

describe("the time of an entry", () => {
  it("comes from the database clock; writeAudit has no way to set it", async () => {
    const before = Date.now();
    await client.exec("BEGIN");
    await writeAudit(db, { action: "ALERT_RAISED", actorRole: "SYSTEM", detail: { kind: "RED_TRANSITION" } });
    const [latest] = await loadAuditLog(db, { limit: 1 });
    await client.exec("ROLLBACK");
    expect(latest.at.getTime()).toBeGreaterThanOrEqual(before - 60_000);
  });
});

describe("seed, on a branch seeded before ticket 2", () => {
  it("adds the audit entries when tenants already exist", async () => {
    const fresh = new PGlite();
    const pg = drizzle(fresh, { schema });
    await migrate(pg, { migrationsFolder: "drizzle" });
    const fdb = pg as unknown as Db;
    expect(await seedDatabase(fdb, TENANTS)).toEqual({ tenants: 12, quarterInputs: 48, snapshots: 0, auditEntries: 0 });
    expect(await seedDatabase(fdb, TENANTS, PAST_AUDIT)).toEqual({ tenants: 0, quarterInputs: 0, snapshots: 0, auditEntries: 5 });
    await fresh.close();
  });

  it("refuses an entry for a unit that does not exist, and saves nothing", async () => {
    const fresh = new PGlite();
    const pg = drizzle(fresh, { schema });
    await migrate(pg, { migrationsFolder: "drizzle" });
    const fdb = pg as unknown as Db;
    const bad = [{ ...PAST_AUDIT[1], unit: "LS2-Z-99-99" }];
    await expect(seedDatabase(fdb, TENANTS, bad)).rejects.toThrow(/unknown unit LS2-Z-99-99/);
    const n = await fresh.query<{ n: number }>("SELECT count(*)::int AS n FROM tenants");
    expect(n.rows[0].n).toBe(0); // one transaction: the tenants rolled back too
    await fresh.close();
  });
});

describe("the database itself refuses", () => {
  const insert = (actor: string, action: string, detail: string, entity = "NULL, NULL") =>
    client.query(`INSERT INTO audit_log (actor_role, action, entity_type, entity_id, detail) VALUES ('${actor}', '${action}', ${entity}, '${detail}')`);

  it("an action outside the closed list", async () => {
    await expect(insert("SYSTEM", "REFERRAL_ACKNOWLEDGED", "{}")).rejects.toThrow(/audit_log_action/);
  });
  it("an actor other than Officer, Manager or System", async () => {
    await expect(insert("AGENCY", "ALERT_RAISED", "{}")).rejects.toThrow(/audit_log_actor_role/);
  });
  it("an entity type outside the list", async () => {
    await expect(insert("SYSTEM", "ALERT_RAISED", "{}", "'units', gen_random_uuid()")).rejects.toThrow(/audit_log_entity_type/);
  });
  it("an entity type without an id, or the other way round", async () => {
    await expect(insert("SYSTEM", "ALERT_RAISED", "{}", "'manager_alerts', NULL")).rejects.toThrow(/audit_log_entity_pair/);
    await expect(insert("SYSTEM", "ALERT_RAISED", "{}", "NULL, gen_random_uuid()")).rejects.toThrow(/audit_log_entity_pair/);
  });
  it("a full IC-shaped number anywhere in the detail, with or without dashes", async () => {
    // Built from zeros at run time, so no IC-shaped literal sits in the repo (house rule 6).
    const dashed = ["0".repeat(6), "0".repeat(2), "0".repeat(4)].join("-");
    const plain = "0".repeat(12);
    await expect(insert("SYSTEM", "ALERT_RAISED", `{"x":"${dashed}"}`)).rejects.toThrow(/audit_log_detail_no_ic/);
    await expect(insert("SYSTEM", "ALERT_RAISED", `{"nested":{"y":"${plain}"}}`)).rejects.toThrow(/audit_log_detail_no_ic/);
  });
  it("detail that is not a JSON object", async () => {
    await expect(insert("SYSTEM", "ALERT_RAISED", '"just a sentence"')).rejects.toThrow(/audit_log_detail_object/);
  });
});

describe("merging stored and generated entries", () => {
  const ev = (key: string, iso: string, unitCode: string | null = null): AuditEvent => ({
    key, at: new Date(iso), actorRole: "SYSTEM", action: "ALERT_RAISED", unitCode, detail: {},
  });
  const syncAt = "2026-12-01T09:12:00+08:00";
  const generated = [ev("sync", syncAt), ev("flag-a", syncAt, "LS2-A-03-07"), ev("flag-b", syncAt, "LS2-B-11-02")];
  const stored = [ev("db-later", "2026-12-01T11:30:00+08:00", "LS2-B-05-09"), ev("db-earlier", "2026-09-01T09:05:00+08:00")];

  it("orders newest first and keeps the sync summary above its flag changes", () => {
    expect(mergeAuditEvents(generated, stored).map((e) => e.key)).toEqual(["db-later", "sync", "flag-a", "flag-b", "db-earlier"]);
  });
  it("keeps only that unit's generated entries for a dossier", () => {
    expect(mergeAuditEvents(generated, [], "LS2-A-03-07").map((e) => e.key)).toEqual(["flag-a"]);
  });
});

describe("screen text", () => {
  it("is built from codes", () => {
    expect(describeAudit("SYNC_COMPLETED", { from: "2026-Q2", to: "2026-Q3", flagChanges: 4, alertsRaised: 1 })).toBe(
      "Quarterly MyGDX sync 2026-Q2 → 2026-Q3: 4 flag changes, 1 alert raised.",
    );
    expect(describeAudit("REFERRAL_SUBMITTED", { agency: "EKASIH_JKM" })).toBe("Referred to eKasih (ICU JPM) / JKM.");
    expect(describeAudit("OVERRIDE_REQUESTED", { engineFlag: "YELLOW", proposedFlag: "GREEN" })).toBe(
      "Proposed Green over Yellow. Awaiting Housing Manager.",
    );
    expect(describeAudit("ALERT_APPROVED", { kind: "ARREARS_ESCALATION" })).toBe("Arrears escalation approved.");
    expect(describeAudit("FLAG_CHANGED", { quarter: "2026-Q4", from: "GREEN", to: "AMBER" })).toBe("Green → Amber (2026-Q4).");
  });
  it("never shows raw JSON for an unknown action or bad detail", () => {
    expect(describeAudit("SOMETHING_NEW", {})).toBe("Unrecognised entry.");
    expect(describeAudit("ALERT_APPROVED", { kind: "NOPE" })).toBe("Entry details unavailable.");
  });
  it("shows Malaysia time whatever the server's time zone", () => {
    expect(formatAuditTime(new Date("2026-12-01T01:12:00Z"))).toBe("Tue 1 Dec 2026, 09:12");
  });
});
