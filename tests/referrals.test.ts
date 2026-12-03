// Ticket 5: referrals, on PGlite as sprn_app, after the demo's Q4 sync.

import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import { loadReferrals, submitReferral } from "@/db/referrals";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { runSync } from "@/db/sync";
import { referralForm, type ReferralForm } from "@/lib/referrals";

const state: { db: Db | null; client: PGlite | null } = { db: null, client: null };
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(async () => {
  await state.client?.close();
  const client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  await seedDatabase(pg as unknown as Db, TENANTS, PAST_AUDIT, SEEDED_SYNCS);
  await client.exec("SET ROLE sprn_app");
  state.client = client;
  state.db = pg as unknown as Db;
  await runSync(state.db); // Q4: Siti (LS2-A-03-07) turns Amber
});
afterAll(async () => {
  await state.client?.close();
});

const q = async <T>(sql: string, params: unknown[] = []) => (await state.client!.query<T>(sql, params)).rows;
const form = (over: Partial<ReferralForm> = {}): ReferralForm => ({
  unitId: "ls2-a-03-07",
  submitKey: randomUUID(),
  requests: ["WELFARE_AID", "OKU_MEDICAL"],
  notes: "Household income dropped after the spouse's OKU assessment.",
  ...over,
});

describe("submitReferral", () => {
  it("saves the referral to the agency that matches the flag, with its audit entry", async () => {
    const r = await submitReferral(state.db!, form());
    expect(r).toMatchObject({ status: "submitted", agency: "EKASIH_JKM", repeated: false });
    const [row] = await q<{ agency: string; requests: string[]; created_by_role: string; quarter: string }>(
      "SELECT r.agency, r.requests, r.created_by_role, s.quarter FROM referrals r JOIN flag_snapshots s ON s.id = r.flag_snapshot_id",
    );
    expect(row).toEqual({ agency: "EKASIH_JKM", requests: ["WELFARE_AID", "OKU_MEDICAL"], created_by_role: "OFFICER", quarter: "2026-Q4" });
    const audit = await q<{ action: string; actor_role: string; entity_type: string; detail: unknown }>(
      "SELECT action, actor_role, entity_type, detail FROM audit_log WHERE action = 'REFERRAL_SUBMITTED' AND entity_type IS NOT NULL",
    );
    expect(audit).toEqual([{ action: "REFERRAL_SUBMITTED", actor_role: "OFFICER", entity_type: "referrals", detail: { agency: "EKASIH_JKM" } }]);
    expect((await loadReferrals(state.db!, "LS2-A-03-07")).map((x) => [x.agency, x.quarter])).toEqual([["EKASIH_JKM", "2026-Q4"]]);
  });

  it("saves a double-clicked submit once (same submit key)", async () => {
    const f = form();
    const first = await submitReferral(state.db!, f);
    const second = await submitReferral(state.db!, f);
    expect(second).toMatchObject({ status: "submitted", repeated: true });
    expect(second.status === "submitted" && first.status === "submitted" && second.referralId === first.referralId).toBe(true);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM referrals"))[0].n).toBe(1);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'referrals'"))[0].n).toBe(1);
  });

  it("refuses a second referral for the same flag result and agency", async () => {
    await submitReferral(state.db!, form());
    expect(await submitReferral(state.db!, form())).toEqual({ status: "already_referred", agency: "EKASIH_JKM" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'referrals'"))[0].n).toBe(1);
  });

  it("refuses a Green tenant, requests from another agency's list, and an unknown unit", async () => {
    expect(await submitReferral(state.db!, form({ unitId: "ls2-a-06-04" }))).toEqual({ status: "no_referral_for_flag", flag: "GREEN" });
    expect(await submitReferral(state.db!, form({ requests: ["DEBT_RECOVERY_NOTICE"] }))).toEqual({ status: "bad_requests" });
    expect(await submitReferral(state.db!, form({ unitId: "ls2-z-99-99" }))).toEqual({ status: "not_found" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM referrals"))[0].n).toBe(0);
  });

  it("routes each flag to its own agency", async () => {
    const cases: [string, string, string[]][] = [
      ["ls2-b-11-02", "JPN_FINANCE_LEGAL", ["ARREARS_RECOVERY"]], // Purple
      ["ls2-b-05-09", "LHDN_PADU", ["INCOME_VERIFICATION"]], // Yellow
      ["ls2-a-08-14", "PR1MA_KPKT_RTO", ["RTO_ELIGIBILITY"]], // Red
    ];
    for (const [unitId, agency, requests] of cases) {
      expect(await submitReferral(state.db!, form({ unitId, requests }))).toMatchObject({ status: "submitted", agency });
    }
  });
});

describe("the form check (Zod, on the server)", () => {
  const check = (over: Record<string, unknown>) => referralForm.safeParse({ ...form(), ...over });
  it("needs at least one request and a note of 10 characters or more", () => {
    expect(check({ requests: [] }).success).toBe(false);
    expect(check({ notes: "   too short  " }).success).toBe(false);
    expect(check({ notes: "x".repeat(1001) }).success).toBe(false);
  });
  it("refuses an IC-shaped number in the note", () => {
    const ic = ["0".repeat(6), "0".repeat(2), "0".repeat(4)].join("-"); // built at run time (house rule 6)
    const r = check({ notes: `Tenant's IC is ${ic}, please check.` });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/IC number/);
  });
  it("refuses a bad unit id or submit key", () => {
    expect(check({ unitId: "../etc" }).success).toBe(false);
    expect(check({ submitKey: "not-a-uuid" }).success).toBe(false);
  });
});

describe("submitReferralAction", () => {
  const data = (f: Partial<Record<string, string | string[]>>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) for (const x of [v].flat()) fd.append(k, x as string);
    return fd;
  };
  it("reports success, or puts each problem next to its field", async () => {
    const { submitReferralAction } = await import("@/app/referrals/actions");
    const ok = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), requests: ["WELFARE_AID"], notes: "Income fell sharply this quarter." }));
    expect(ok).toEqual({ ok: true, message: "Referral to eKasih (ICU JPM) / JKM submitted." });
    const bad = await submitReferralAction({ ok: false }, data({ unitId: "ls2-b-11-02", submitKey: randomUUID(), notes: "short" }));
    expect(bad.ok).toBe(false);
    expect(bad.fieldErrors?.requests).toMatch(/at least one/);
    expect(bad.fieldErrors?.notes).toMatch(/at least 10/);
    const dup = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), requests: ["WELFARE_AID"], notes: "Income fell sharply this quarter." }));
    expect(dup.fieldErrors?.form).toMatch(/already referred/);
  });
});

describe("the database refuses", () => {
  const ids = async (code: string, quarter = "2026-Q4") =>
    (await q<{ tenant_id: string; snapshot_id: string }>(
      `SELECT t.id AS tenant_id, s.id AS snapshot_id FROM tenants t JOIN units u ON u.id = t.unit_id
         JOIN flag_snapshots s ON s.tenant_id = t.id AND s.quarter = $2 WHERE u.code = $1`,
      [code, quarter],
    ))[0];
  const insert = async (code: string, agency: string, requests: string[], extra: { notes?: string; role?: string; snapshotOf?: string } = {}) => {
    const own = await ids(code);
    const snap = extra.snapshotOf ? (await ids(extra.snapshotOf)).snapshot_id : own.snapshot_id;
    return state.client!.query(
      "INSERT INTO referrals (tenant_id, flag_snapshot_id, agency, requests, notes, created_by_role, submit_key) VALUES ($1, $2, $3, $4, $5, $6, gen_random_uuid())",
      [own.tenant_id, snap, agency, requests, extra.notes ?? "A note of enough length.", extra.role ?? "OFFICER"],
    );
  };
  it("a referral to an agency that does not match the flag, or for a Green result", async () => {
    await expect(insert("LS2-A-03-07", "LHDN_PADU", ["INCOME_VERIFICATION"])).rejects.toThrow(/does not match flag AMBER/);
    await expect(insert("LS2-A-06-04", "EKASIH_JKM", ["WELFARE_AID"])).rejects.toThrow(/does not match flag GREEN/);
  });
  it("requests from another agency's list, or none", async () => {
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", ["DEBT_RECOVERY_NOTICE"])).rejects.toThrow(/referrals_requests_match_agency/);
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", [])).rejects.toThrow(/referrals_requests_present/);
  });
  it("a short note, an IC-shaped number, or a submitter other than the officer", async () => {
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", ["WELFARE_AID"], { notes: "short" })).rejects.toThrow(/referrals_notes_length/);
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", ["WELFARE_AID"], { notes: `IC ${"0".repeat(12)} here` })).rejects.toThrow(/referrals_notes_no_ic/);
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", ["WELFARE_AID"], { role: "MANAGER" })).rejects.toThrow(/referrals_created_by_officer/);
  });
  it("a referral pointing at another tenant's flag result", async () => {
    await expect(insert("LS2-A-03-07", "EKASIH_JKM", ["WELFARE_AID"], { snapshotOf: "LS2-A-12-01" })).rejects.toThrow(/referrals_snapshot_fk/);
  });
  it("any change or removal by the app role", async () => {
    await submitReferral(state.db!, form());
    await expect(state.client!.query("UPDATE referrals SET notes = 'changed afterwards'")).rejects.toThrow(/permission denied/);
    await expect(state.client!.query("DELETE FROM referrals")).rejects.toThrow(/permission denied/);
  });
});
