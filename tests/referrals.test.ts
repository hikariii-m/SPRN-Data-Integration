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
const acting = vi.hoisted(() => ({ role: "OFFICER" as "OFFICER" | "MANAGER", lang: "en" as "en" | "ms" }));
vi.mock("@/lib/session", () => ({ getRole: async () => acting.role, getLang: async () => acting.lang }));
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
  flagShown: "AMBER",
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
    expect(await submitReferral(state.db!, form({ unitId: "ls2-a-06-04", flagShown: "GREEN" }))).toEqual({ status: "no_referral_for_flag", flag: "GREEN" });
    expect(await submitReferral(state.db!, form({ requests: ["DEBT_RECOVERY_NOTICE"] }))).toEqual({ status: "bad_requests" });
    expect(await submitReferral(state.db!, form({ unitId: "ls2-z-99-99" }))).toEqual({ status: "not_found" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM referrals"))[0].n).toBe(0);
  });

  it("routes each flag to its own agency", async () => {
    const cases: [string, ReferralForm["flagShown"], string, string[]][] = [
      ["ls2-b-11-02", "PURPLE", "JPN_FINANCE_LEGAL", ["ARREARS_RECOVERY"]],
      ["ls2-b-05-09", "YELLOW", "LHDN_PADU", ["INCOME_VERIFICATION"]],
      ["ls2-a-08-14", "RED", "PR1MA_KPKT_RTO", ["RTO_ELIGIBILITY"]],
    ];
    for (const [unitId, flagShown, agency, requests] of cases) {
      expect(await submitReferral(state.db!, form({ unitId, flagShown, requests }))).toMatchObject({ status: "submitted", agency });
    }
  });

  it("refuses when the flag changed since the form was opened (a sync ran in between)", async () => {
    expect(await submitReferral(state.db!, form({ flagShown: "GREEN" }))).toEqual({ status: "flag_changed", flag: "AMBER" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM referrals"))[0].n).toBe(0);
  });

  it("does not report another unit's referral for a reused submit key", async () => {
    const f = form();
    await submitReferral(state.db!, f);
    expect(await submitReferral(state.db!, { ...f, unitId: "ls2-b-11-02", flagShown: "PURPLE", requests: ["ARREARS_RECOVERY"] })).toEqual({ status: "stale_form" });
  });
});

describe("the form check (Zod, on the server)", () => {
  const check = (over: Record<string, unknown>) => referralForm.safeParse({ ...form(), ...over });
  it("needs at least one request and a note of 10 characters or more", () => {
    expect(check({ requests: [] }).success).toBe(false);
    expect(check({ notes: "   too short  " }).success).toBe(false);
    expect(check({ notes: "x".repeat(1001) }).success).toBe(false);
    expect(check({ requests: Array.from({ length: 11 }, () => "WELFARE_AID") }).success).toBe(false);
    expect(check({ flagShown: "BLUE" }).success).toBe(false);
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
    const ok = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: ["WELFARE_AID"], notes: "Income fell sharply this quarter." }));
    expect(ok).toEqual({ ok: true, message: "Referral to eKasih (ICU JPM) / JKM submitted." });
    const bad = await submitReferralAction({ ok: false }, data({ unitId: "ls2-b-11-02", submitKey: randomUUID(), flagShown: "PURPLE", notes: "short" }));
    expect(bad.ok).toBe(false);
    expect(bad.fieldErrors?.requests).toMatch(/at least one/);
    expect(bad.fieldErrors?.notes).toMatch(/at least 10/);
    const dup = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: ["WELFARE_AID"], notes: "Income fell sharply this quarter." }));
    expect(dup.fieldErrors?.form).toMatch(/already referred/);
  });

  it("answers in BM when the screen is in Bahasa Malaysia (ticket 9)", async () => {
    const { submitReferralAction } = await import("@/app/referrals/actions");
    acting.lang = "ms";
    try {
      const bad = await submitReferralAction({ ok: false }, data({ unitId: "ls2-b-11-02", submitKey: randomUUID(), flagShown: "PURPLE", notes: "pendek" }));
      expect(bad.fieldErrors?.requests).toBe("Pilih sekurang-kurangnya satu permohonan.");
      expect(bad.fieldErrors?.notes).toBe("Tambah catatan ringkas untuk agensi (sekurang-kurangnya 10 aksara).");
      const ok = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: ["WELFARE_AID"], notes: "Pendapatan jatuh suku tahun ini." }));
      expect(ok).toEqual({ ok: true, message: "Rujukan kepada eKasih (ICU JPM) / JKM telah dihantar." });
    } finally {
      acting.lang = "en";
    }
  });

  it("hands back what was typed when it refuses, so the form is not wiped", async () => {
    const { submitReferralAction } = await import("@/app/referrals/actions");
    const long = "A long note the officer took time to write. ".repeat(30); // over 1,000 characters
    const r = await submitReferralAction({ ok: false, attempt: 1 }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: ["OKU_MEDICAL"], notes: long }));
    expect(r.fieldErrors?.notes).toMatch(/under 1000/);
    expect(r.values).toEqual({ notes: long, requests: ["OKU_MEDICAL"] });
    expect(r.attempt).toBe(2);
  });

  it("logs a database failure without the officer's note", async () => {
    const { submitReferralAction } = await import("@/app/referrals/actions");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await state.client!.exec("RESET ROLE");
    await state.client!.exec("REVOKE INSERT ON referrals FROM sprn_app"); // make the insert fail
    await state.client!.exec("SET ROLE sprn_app");
    const note = "Private detail about the family situation here.";
    const r = await submitReferralAction({ ok: false }, data({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: ["WELFARE_AID"], notes: note }));
    expect(r.fieldErrors?.form).toMatch(/could not be saved/);
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toMatch(/permission denied/);
    expect(logged).not.toContain("Private detail");
    log.mockRestore();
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
  it("a second referral for the same result and agency, or a reused submit key, at database level", async () => {
    await submitReferral(state.db!, form());
    const [r] = await q<{ tenant_id: string; flag_snapshot_id: string; submit_key: string }>("SELECT tenant_id, flag_snapshot_id, submit_key FROM referrals");
    const ins = (key: string) =>
      state.client!.query(
        "INSERT INTO referrals (tenant_id, flag_snapshot_id, agency, requests, notes, created_by_role, submit_key) VALUES ($1, $2, 'EKASIH_JKM', ARRAY['WELFARE_AID'], 'Another note here.', 'OFFICER', $3)",
        [r.tenant_id, r.flag_snapshot_id, key],
      );
    await expect(ins(randomUUID())).rejects.toThrow(/referrals_snapshot_agency/);
    await expect(ins(r.submit_key)).rejects.toThrow(/referrals_submit_key|referrals_snapshot_agency/);
  });
  it("any change or removal by the app role", async () => {
    await submitReferral(state.db!, form());
    await expect(state.client!.query("UPDATE referrals SET notes = 'changed afterwards'")).rejects.toThrow(/permission denied/);
    await expect(state.client!.query("DELETE FROM referrals")).rejects.toThrow(/permission denied/);
  });
});

describe("referrals are the Officer's (ticket 8)", () => {
  it("refuses the Housing Manager with a message, keeps the typed note, saves nothing", async () => {
    const { submitReferralAction } = await import("@/app/referrals/actions");
    acting.role = "MANAGER";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ unitId: "ls2-a-03-07", submitKey: randomUUID(), flagShown: "AMBER", requests: "WELFARE_AID", notes: "Income fell sharply this quarter." })) fd.append(k, v);
      const r = await submitReferralAction({ ok: false }, fd);
      expect(r.fieldErrors?.form).toBe("Switch to the Officer to submit a referral. Nothing was saved.");
      expect(r.values?.notes).toBe("Income fell sharply this quarter.");
      expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM referrals"))[0].n).toBe(0);
      expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE action = 'REFERRAL_SUBMITTED' AND entity_type IS NOT NULL"))[0].n).toBe(0);
      expect(warn).toHaveBeenCalledWith("[referral] refused: acting as MANAGER");
    } finally {
      acting.role = "OFFICER";
      warn.mockRestore();
    }
  });
});
