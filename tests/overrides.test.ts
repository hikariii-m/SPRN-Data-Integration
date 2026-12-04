// Ticket 6: override requests, on PGlite as sprn_app, after the demo's Q4 sync.

import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import { loadPendingOverride, submitOverride } from "@/db/overrides";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { runSync } from "@/db/sync";
import { loadOpenAlerts } from "@/db/syncInfo";
import { overrideForm, type OverrideForm } from "@/lib/overrides";

const state: { db: Db | null; client: PGlite | null } = { db: null, client: null };
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
const acting = vi.hoisted(() => ({ role: "OFFICER" as "OFFICER" | "MANAGER", lang: "en" as "en" | "ms" }));
vi.mock("@/lib/session", () => ({ getRole: async () => acting.role, getLang: async () => acting.lang }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

beforeEach(async () => {
  await state.client?.close();
  const client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  await seedDatabase(pg as unknown as Db, TENANTS, PAST_AUDIT, SEEDED_SYNCS);
  await client.exec("SET ROLE sprn_app");
  state.client = client;
  state.db = pg as unknown as Db;
  await runSync(state.db); // Q4: LS2-B-05-09 turns Yellow
});
afterAll(async () => {
  await state.client?.close();
});

const q = async <T>(sql: string, params: unknown[] = []) => (await state.client!.query<T>(sql, params)).rows;
const count = async (sql: string) => (await q<{ n: number }>(sql))[0].n;
const form = (over: Partial<OverrideForm> = {}): OverrideForm => ({
  unitId: "ls2-b-05-09",
  submitKey: randomUUID(),
  flagShown: "YELLOW",
  proposedFlag: "GREEN",
  reason: "Tenant showed payslips: the Q4 bonus was a one-off, not a raise.",
  ...over,
});

describe("submitOverride", () => {
  it("saves the request, its Manager alert and an audit entry; the engine result is untouched", async () => {
    const r = await submitOverride(state.db!, form());
    expect(r).toMatchObject({ status: "submitted", proposedFlag: "GREEN", repeated: false });

    const [o] = await q<{ engine_flag: string; proposed_flag: string; requested_by_role: string; alert_status: string }>(
      "SELECT o.engine_flag, o.proposed_flag, o.requested_by_role, a.status AS alert_status FROM overrides o JOIN manager_alerts a ON a.override_id = o.id",
    );
    // Pending = its alert is OPEN: the decision lives on the alert (DATABASE.md).
    expect(o).toEqual({ engine_flag: "YELLOW", proposed_flag: "GREEN", requested_by_role: "OFFICER", alert_status: "OPEN" });

    const alerts = (await loadOpenAlerts(state.db!)).filter((a) => a.kind === "OVERRIDE_APPROVAL");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ unitCode: "LS2-B-05-09", quarter: "2026-Q4", override: { engineFlag: "YELLOW", proposedFlag: "GREEN" } });

    const audit = await q<{ actor_role: string; entity_type: string; detail: unknown }>(
      "SELECT actor_role, entity_type, detail FROM audit_log WHERE action = 'OVERRIDE_REQUESTED'",
    );
    expect(audit).toEqual([{ actor_role: "OFFICER", entity_type: "overrides", detail: { engineFlag: "YELLOW", proposedFlag: "GREEN" } }]);

    const snap = await q<{ flag: string }>(
      "SELECT s.flag FROM flag_snapshots s JOIN tenants t ON t.id = s.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-05-09' AND s.quarter = '2026-Q4'",
    );
    expect(snap[0].flag).toBe("YELLOW");
    expect(await loadPendingOverride(state.db!, "LS2-B-05-09")).toMatchObject({ proposedFlag: "GREEN", quarter: "2026-Q4" });
  });

  it("saves a double-clicked submit once", async () => {
    const f = form();
    await submitOverride(state.db!, f);
    expect(await submitOverride(state.db!, f)).toMatchObject({ status: "submitted", repeated: true });
    expect(await count("SELECT count(*)::int AS n FROM overrides")).toBe(1);
    expect(await count("SELECT count(*)::int AS n FROM manager_alerts WHERE kind = 'OVERRIDE_APPROVAL'")).toBe(1);
    expect(await count("SELECT count(*)::int AS n FROM audit_log WHERE action = 'OVERRIDE_REQUESTED'")).toBe(1);
  });

  it("allows one pending override per tenant", async () => {
    await submitOverride(state.db!, form());
    expect(await submitOverride(state.db!, form({ proposedFlag: "AMBER" }))).toEqual({ status: "already_pending" });
    expect(await count("SELECT count(*)::int AS n FROM overrides")).toBe(1);
    expect(await count("SELECT count(*)::int AS n FROM audit_log WHERE action = 'OVERRIDE_REQUESTED'")).toBe(1);
  });

  it("refuses when the flag changed since the form opened, a reused key for another unit, or an unknown unit", async () => {
    expect(await submitOverride(state.db!, form({ flagShown: "GREEN", proposedFlag: "AMBER" }))).toEqual({ status: "flag_changed", flag: "YELLOW" });
    const f = form();
    await submitOverride(state.db!, f);
    expect(await submitOverride(state.db!, { ...f, unitId: "ls2-a-03-07", flagShown: "AMBER" })).toEqual({ status: "stale_form" });
    expect(await submitOverride(state.db!, form({ unitId: "ls2-z-99-99" }))).toEqual({ status: "not_found" });
  });

  it("shows on the Manager centre with the officer's reason", async () => {
    await submitOverride(state.db!, form());
    const { getAlerts } = await import("@/lib/records");
    const ovr = (await getAlerts()).find((a) => a.kind === "OVERRIDE_APPROVAL")!;
    expect(ovr).toMatchObject({ tenantId: "ls2-b-05-09", priority: "MEDIUM", proposedFlag: "GREEN", officerReason: form().reason });
    expect(ovr.summary).toBe("Officer proposes Green over the engine's Yellow (2026-Q4 result).");
  });
});

describe("the form check (Zod, on the server)", () => {
  const check = (over: Record<string, unknown>) => overrideForm.safeParse({ ...form(), ...over });
  it("needs a reason of 20 to 1,000 characters, without an IC-shaped number", () => {
    expect(check({ reason: "too short" }).success).toBe(false);
    expect(check({ reason: "x".repeat(1001) }).success).toBe(false);
    expect(check({ reason: `Documents for ${"0".repeat(12)} checked by me.` }).success).toBe(false);
  });
  it("needs a proposed flag different from the engine's", () => {
    const r = check({ proposedFlag: "YELLOW" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["proposedFlag"]);
  });
});

describe("submitOverrideAction", () => {
  const data = (f: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) fd.append(k, v);
    return fd;
  };
  it("reports success, keeps what was typed on refusal, and refuses a second pending one", async () => {
    const { submitOverrideAction } = await import("@/app/overrides/actions");
    const base = { unitId: "ls2-b-05-09", flagShown: "YELLOW", proposedFlag: "GREEN" };
    const short = await submitOverrideAction({ ok: false }, data({ ...base, submitKey: randomUUID(), reason: "not enough" }));
    expect(short.fieldErrors?.reason).toMatch(/at least 20/);
    expect(short.values).toEqual({ proposedFlag: "GREEN", reason: "not enough" });
    const ok = await submitOverrideAction(short, data({ ...base, submitKey: randomUUID(), reason: form().reason }));
    expect(ok).toEqual({ ok: true, message: "Override to Green requested. Waiting for the Housing Manager." });
    const second = await submitOverrideAction({ ok: false }, data({ ...base, submitKey: randomUUID(), reason: form().reason }));
    expect(second.fieldErrors?.form).toMatch(/already waiting/);
  });
});

describe("the database refuses", () => {
  const snapFor = async (code: string) =>
    (await q<{ tenant_id: string; id: string; flag: string }>(
      "SELECT s.tenant_id, s.id, s.flag FROM flag_snapshots s JOIN tenants t ON t.id = s.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = $1 AND s.quarter = '2026-Q4'",
      [code],
    ))[0];
  const insert = async (code: string, over: { engine?: string; proposed?: string; reason?: string; role?: string; snapOf?: string } = {}) => {
    const own = await snapFor(code);
    const snap = over.snapOf ? await snapFor(over.snapOf) : own;
    return state.client!.query(
      "INSERT INTO overrides (tenant_id, flag_snapshot_id, engine_flag, proposed_flag, reason, requested_by_role, submit_key) VALUES ($1, $2, $3, $4, $5, $6, gen_random_uuid())",
      [own.tenant_id, snap.id, over.engine ?? snap.flag, over.proposed ?? "GREEN", over.reason ?? "A reason long enough to be accepted.", over.role ?? "OFFICER"],
    );
  };
  it("an engine flag that is not the stored result, or another tenant's result", async () => {
    await expect(insert("LS2-B-05-09", { engine: "RED" })).rejects.toThrow(/overrides_snapshot_fk/);
    await expect(insert("LS2-B-05-09", { snapOf: "LS2-A-03-07" })).rejects.toThrow(/overrides_snapshot_fk/);
  });
  it("proposing the engine's own flag, a short reason, an IC-shaped number, or a requester other than the officer", async () => {
    await expect(insert("LS2-B-05-09", { proposed: "YELLOW" })).rejects.toThrow(/overrides_proposed_differs/);
    await expect(insert("LS2-B-05-09", { reason: "short" })).rejects.toThrow(/overrides_reason_length/);
    await expect(insert("LS2-B-05-09", { reason: `Seen ${"0".repeat(12)} on file today.` })).rejects.toThrow(/overrides_reason_no_ic/);
    await expect(insert("LS2-B-05-09", { role: "MANAGER" })).rejects.toThrow(/overrides_requested_by_officer/);
  });
  it("a second open override alert (pending request) for the same tenant", async () => {
    await submitOverride(state.db!, form());
    await insert("LS2-B-05-09", { proposed: "AMBER" }); // a bare request row is allowed…
    const [second] = await q<{ id: string; tenant_id: string }>("SELECT id, tenant_id FROM overrides WHERE proposed_flag = 'AMBER'");
    await expect(
      state.client!.query("INSERT INTO manager_alerts (tenant_id, quarter, kind, override_id) VALUES ($1, '2026-Q4', 'OVERRIDE_APPROVAL', $2)", [second.tenant_id, second.id]),
    ).rejects.toThrow(/manager_alerts_one_open_override/); // …but it cannot become a second pending one
  });
  it("an override alert without its override, a second alert for one override, or a sync alert with one", async () => {
    await submitOverride(state.db!, form());
    const [o] = await q<{ id: string; tenant_id: string }>("SELECT id, tenant_id FROM overrides");
    const alert = (kind: string, overrideId: string | null) =>
      state.client!.query("INSERT INTO manager_alerts (tenant_id, quarter, kind, override_id) VALUES ($1, '2026-Q4', $2, $3)", [o.tenant_id, kind, overrideId]);
    await expect(alert("OVERRIDE_APPROVAL", null)).rejects.toThrow(/manager_alerts_override_link/);
    await expect(alert("OVERRIDE_APPROVAL", o.id)).rejects.toThrow(/manager_alerts_override_unique|manager_alerts_one_open_override/);
    await expect(alert("ARREARS_ESCALATION", o.id)).rejects.toThrow(/manager_alerts_override_link/);
  });
  it("any change to a request, or any removal, by the app role", async () => {
    await submitOverride(state.db!, form());
    await expect(state.client!.query("UPDATE overrides SET reason = 'changed after the fact, quietly'")).rejects.toThrow(/permission denied/);
    await expect(state.client!.query("DELETE FROM overrides")).rejects.toThrow(/permission denied/);
  });
});

describe("a pending override over time", () => {
  it("survives a later sync, still for its own quarter, and is left out of that sync's alerts", async () => {
    await submitOverride(state.db!, form());
    // Owner loads 2027-Q1 agency data for every tenant (copy of Q4), as the mock agencies would.
    await state.client!.exec("RESET ROLE");
    await state.client!.exec(
      "INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) SELECT tenant_id, '2027-Q1', income_sen, ekasih, arrears_sen, arrears_months FROM quarter_inputs WHERE quarter = '2026-Q4'",
    );
    await state.client!.exec("SET ROLE sprn_app");
    expect(await runSync(state.db!)).toMatchObject({ status: "synced", quarter: "2027-Q1" });
    expect(await loadPendingOverride(state.db!, "LS2-B-05-09")).toMatchObject({ proposedFlag: "GREEN", quarter: "2026-Q4" });
    const { getSyncAlerts } = await import("@/lib/records");
    expect((await getSyncAlerts("2026-Q4")).some((a) => a.kind === "OVERRIDE_APPROVAL")).toBe(false);
  });

  it("is no longer pending once its alert is decided", async () => {
    await submitOverride(state.db!, form());
    await state.client!.exec("RESET ROLE"); // the Manager's decision path arrives in ticket 7
    await state.client!.exec("UPDATE manager_alerts SET status = 'APPROVED', decided_role = 'MANAGER', decided_at = now() WHERE kind = 'OVERRIDE_APPROVAL'");
    await state.client!.exec("SET ROLE sprn_app");
    expect(await loadPendingOverride(state.db!, "LS2-B-05-09")).toBeNull();
    // …and a new request may then be made.
    expect(await submitOverride(state.db!, form({ proposedFlag: "AMBER" }))).toMatchObject({ status: "submitted" });
  });

  it("counts reason length in characters, as the database does", () => {
    expect(overrideForm.safeParse({ ...form(), reason: "🙂".repeat(10) }).success).toBe(false); // 10 characters, 20 UTF-16 units
  });
});

describe("override requests are the Officer's (ticket 8)", () => {
  it("refuses the Housing Manager and saves nothing", async () => {
    const { submitOverrideAction } = await import("@/app/overrides/actions");
    acting.role = "MANAGER";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ unitId: "ls2-b-05-09", submitKey: randomUUID(), flagShown: "YELLOW", proposedFlag: "GREEN", reason: form().reason })) fd.append(k, v);
      const r = await submitOverrideAction({ ok: false }, fd);
      expect(r.fieldErrors?.form).toBe("Switch to the Officer to request an override. Nothing was saved.");
      expect(await count("SELECT count(*)::int AS n FROM overrides")).toBe(0);
      expect(await count("SELECT count(*)::int AS n FROM audit_log WHERE action = 'OVERRIDE_REQUESTED'")).toBe(0);
      expect(warn).toHaveBeenCalledWith("[override] refused: acting as MANAGER");
    } finally {
      acting.role = "OFFICER";
      warn.mockRestore();
    }
  });
});

describe("in Bahasa Malaysia (ticket 9)", () => {
  it("answers in BM, and saves the same data as in English", async () => {
    const { submitOverrideAction } = await import("@/app/overrides/actions");
    acting.lang = "ms";
    try {
      const fd = (reason: string) => {
        const d = new FormData();
        for (const [k, v] of Object.entries({ unitId: "ls2-b-05-09", submitKey: randomUUID(), flagShown: "YELLOW", proposedFlag: "GREEN", reason })) d.append(k, v);
        return d;
      };
      const short = await submitOverrideAction({ ok: false }, fd("terlalu pendek"));
      expect(short.fieldErrors?.reason).toBe("Terangkan sebab dalam sekurang-kurangnya 20 aksara. Pengurus dan log audit bergantung kepadanya.");
      const ok = await submitOverrideAction(short, fd(form().reason));
      expect(ok).toEqual({ ok: true, message: "Pindaan status kepada Hijau telah dipohon. Menunggu Pengurus Perumahan." });
      expect(await count("SELECT count(*)::int AS n FROM overrides WHERE proposed_flag = 'GREEN'")).toBe(1);
      acting.role = "MANAGER";
      const refused = await submitOverrideAction({ ok: false }, fd(form().reason));
      expect(refused.fieldErrors?.form).toBe("Tukar kepada Pegawai untuk memohon pindaan status. Tiada apa-apa yang disimpan.");
    } finally {
      acting.lang = "en";
      acting.role = "OFFICER";
    }
  });
});
