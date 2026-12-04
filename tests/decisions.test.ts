// Ticket 7: the Housing Manager's decisions, on PGlite as sprn_app, after the
// demo's Q4 sync (4 alerts) and, where needed, an officer's override request.

import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import type { Db } from "@/db/connect";
import { decideAlert, preparedFor } from "@/db/decisions";
import { submitOverride } from "@/db/overrides";
import { submitReferral } from "@/db/referrals";
import * as schema from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { runSync } from "@/db/sync";
import { loadOpenAlerts } from "@/db/syncInfo";
import { describeAudit } from "@/lib/audit";
import { decisionForm } from "@/lib/decisions";

const state: { db: Db | null; client: PGlite | null } = { db: null, client: null };
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
const acting = vi.hoisted(() => ({ role: "MANAGER" as "OFFICER" | "MANAGER", lang: "en" as "en" | "ms" }));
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
  await runSync(state.db);
});
afterAll(async () => {
  await state.client?.close();
});

const q = async <T>(sql: string, params: unknown[] = []) => (await state.client!.query<T>(sql, params)).rows;
const alertId = async (unit: string, kind: string) => (await loadOpenAlerts(state.db!)).find((a) => a.unitCode === unit && a.kind === kind)!.id;
const approve = async (id: string, comment = "") => decideAlert(state.db!, { alertId: id, decision: "APPROVE", comment }, "MANAGER");
const reject = async (id: string, comment: string) => decideAlert(state.db!, { alertId: id, decision: "REJECT", comment }, "MANAGER");
const requestOverride = (over: Record<string, string> = {}) =>
  submitOverride(state.db!, {
    unitId: "ls2-b-05-09",
    submitKey: randomUUID(),
    flagShown: "YELLOW",
    proposedFlag: "GREEN",
    reason: "Tenant showed payslips: the Q4 bonus was a one-off, not a raise.",
    ...over,
  } as Parameters<typeof submitOverride>[1]);

describe("approving", () => {
  it("a Red transition prepares the 60-day notice and the transition plan, and is audited", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    expect(await approve(id)).toEqual({ status: "decided", decision: "APPROVED", kind: "RED_TRANSITION", prepared: ["REASSESSMENT_NOTICE", "TRANSITION_PLAN"] });
    const [a] = await q<{ status: string; decided_role: string; ok: boolean }>("SELECT status, decided_role, decided_at IS NOT NULL AS ok FROM manager_alerts WHERE id = $1", [id]);
    expect(a).toEqual({ status: "APPROVED", decided_role: "MANAGER", ok: true });
    expect((await q<{ kind: string }>("SELECT kind FROM prepared_actions WHERE alert_id = $1 ORDER BY kind", [id])).map((r) => r.kind)).toEqual(["REASSESSMENT_NOTICE", "TRANSITION_PLAN"]);
    const [audit] = await q<{ action: string; actor_role: string; detail: unknown }>("SELECT action, actor_role, detail FROM audit_log WHERE entity_id = $1 AND action <> 'ALERT_RAISED'", [id]);
    expect(audit).toEqual({ action: "ALERT_APPROVED", actor_role: "MANAGER", detail: { kind: "RED_TRANSITION", prepared: ["REASSESSMENT_NOTICE", "TRANSITION_PLAN"] } });
    expect(describeAudit(audit.action, audit.detail)).toBe("Red transition approved. Prepared: 60-day reassessment notice, 6-month transition plan.");
  });

  it("a Purple arrears escalation prepares a recovery case; a hardship (Amber) one a rent restructuring plan", async () => {
    expect(await approve(await alertId("LS2-B-11-02", "ARREARS_ESCALATION"))).toMatchObject({ prepared: ["RECOVERY_CASE"] });
    expect(await approve(await alertId("LS2-A-12-01", "ARREARS_ESCALATION"))).toMatchObject({ prepared: ["RESTRUCTURING_PLAN"] });
  });

  it("an override changes the displayed flag; the engine's result stays on record", async () => {
    await requestOverride();
    expect(await approve(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"), "Payslips checked in person.")).toMatchObject({ decision: "APPROVED", prepared: [] });
    const [c] = await q<{ engine_flag: string; display_flag: string }>(
      "SELECT c.engine_flag, c.display_flag FROM current_flags c JOIN tenants t ON t.id = c.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-05-09'",
    );
    expect(c).toEqual({ engine_flag: "YELLOW", display_flag: "GREEN" });
    const { getRecords } = await import("@/lib/records");
    const r = (await getRecords()).find((x) => x.tenant.unit === "LS2-B-05-09")!;
    expect([r.current.flag, r.display]).toEqual(["YELLOW", { flag: "GREEN", overridden: true }]);
  });
});

describe("rejecting", () => {
  it("needs a comment, prepares nothing, and keeps the comment", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    expect(decisionForm.safeParse({ alertId: id, decision: "REJECT", comment: "" }).success).toBe(false);
    expect(await reject(id, "Household is moving out next month anyway.")).toMatchObject({ status: "decided", decision: "REJECTED", prepared: [] });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM prepared_actions"))[0].n).toBe(0);
    const [a] = await q<{ comment: string }>("SELECT comment FROM manager_alerts WHERE id = $1", [id]);
    expect(a.comment).toBe("Household is moving out next month anyway.");
  });

  it("a rejected override leaves the engine's flag displayed", async () => {
    await requestOverride();
    await reject(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"), "Bonus is recurring per the employer letter.");
    const [c] = await q<{ display_flag: string }>(
      "SELECT c.display_flag FROM current_flags c JOIN tenants t ON t.id = c.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-05-09'",
    );
    expect(c.display_flag).toBe("YELLOW");
  });
});

describe("deciding twice", () => {
  it("the second decision is refused and changes nothing", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    await approve(id);
    expect(await reject(id, "Changed my mind about this one.")).toMatchObject({ status: "already_decided", decision: "APPROVED" });
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1 AND action IN ('ALERT_APPROVED', 'ALERT_REJECTED')", [id]))[0].n).toBe(1);
    expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM prepared_actions WHERE alert_id = $1", [id]))[0].n).toBe(2);
  });
});

describe("an override for a result a newer sync replaced (decision D)", () => {
  it("cannot be approved, but can be rejected", async () => {
    await requestOverride();
    const id = await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL");
    await state.client!.exec("RESET ROLE");
    await state.client!.exec(
      "INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) SELECT tenant_id, '2027-Q1', income_sen, ekasih, arrears_sen, arrears_months FROM quarter_inputs WHERE quarter = '2026-Q4'",
    );
    await state.client!.exec("SET ROLE sprn_app");
    await runSync(state.db!);
    expect(await approve(id)).toEqual({ status: "override_outdated" });
    expect(await reject(id, "Superseded by the 2027-Q1 result.")).toMatchObject({ status: "decided", decision: "REJECTED" });
  });
});

describe("referrals follow the displayed flag (decision C)", () => {
  it("after an approved override to Green there is no referral route", async () => {
    await requestOverride();
    await approve(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"));
    const r = await submitReferral(state.db!, { unitId: "ls2-b-05-09", submitKey: randomUUID(), flagShown: "GREEN", requests: ["INCOME_VERIFICATION"], notes: "Checking income again." });
    expect(r).toEqual({ status: "no_referral_for_flag", flag: "GREEN" });
  });
  it("the database refuses a referral by the engine's flag once an override is approved", async () => {
    await requestOverride({ proposedFlag: "AMBER" });
    await approve(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"));
    const [ids] = await q<{ tenant_id: string; id: string }>(
      "SELECT s.tenant_id, s.id FROM flag_snapshots s JOIN tenants t ON t.id = s.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-05-09' AND s.quarter = '2026-Q4'",
    );
    await expect(
      state.client!.query(
        "INSERT INTO referrals (tenant_id, flag_snapshot_id, agency, requests, notes, created_by_role, submit_key) VALUES ($1, $2, 'LHDN_PADU', ARRAY['INCOME_VERIFICATION'], 'Checking income again.', 'OFFICER', gen_random_uuid())",
        [ids.tenant_id, ids.id],
      ),
    ).rejects.toThrow(/does not match flag AMBER/);
    expect(await submitReferral(state.db!, { unitId: "ls2-b-05-09", submitKey: randomUUID(), flagShown: "AMBER", requests: ["WELFARE_AID"], notes: "Hardship confirmed by the Manager." })).toMatchObject({ status: "submitted", agency: "EKASIH_JKM" });
  });
});

describe("the database refuses", () => {
  it("a prepared action for an alert that is not approved, or one that does not fit the alert", async () => {
    const red = await alertId("LS2-A-08-14", "RED_TRANSITION");
    const [t] = await q<{ tenant_id: string }>("SELECT tenant_id FROM manager_alerts WHERE id = $1", [red]);
    const prep = (alert: string, kind: string) => state.client!.query("INSERT INTO prepared_actions (alert_id, tenant_id, kind) VALUES ($1, $2, $3)", [alert, t.tenant_id, kind]);
    await expect(prep(red, "REASSESSMENT_NOTICE")).rejects.toThrow(/unless the alert is approved/);
    await approve(red);
    await expect(prep(red, "RECOVERY_CASE")).rejects.toThrow(/does not fit/);
    await expect(prep(red, "REASSESSMENT_NOTICE")).rejects.toThrow(/prepared_actions_alert_kind/);
  });

  it("changing a decided alert, or anything but the decision, even as the owner", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    await expect(state.client!.query("UPDATE manager_alerts SET quarter = '2026-Q3' WHERE id = $1", [id])).rejects.toThrow(/permission denied|only the decision/);
    await approve(id);
    await state.client!.exec("RESET ROLE");
    await expect(state.client!.query("UPDATE manager_alerts SET status = 'REJECTED', comment = 'Owner tries to flip it.' WHERE id = $1", [id])).rejects.toThrow(/already decided/);
    await state.client!.exec("SET ROLE sprn_app");
  });

  it("a decision without a Manager, a short comment, or an IC-shaped number", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    await expect(state.client!.query("UPDATE manager_alerts SET status = 'APPROVED', decided_role = 'OFFICER', decided_at = now() WHERE id = $1", [id])).rejects.toThrow(/manager_alerts_decision/);
    await expect(state.client!.query("UPDATE manager_alerts SET status = 'REJECTED', decided_role = 'MANAGER', decided_at = now(), comment = 'no' WHERE id = $1", [id])).rejects.toThrow(/manager_alerts_comment_length/);
    await expect(
      state.client!.query("UPDATE manager_alerts SET status = 'REJECTED', decided_role = 'MANAGER', decided_at = now(), comment = $2 WHERE id = $1", [id, `See ${"0".repeat(12)} file.`]),
    ).rejects.toThrow(/manager_alerts_comment_no_ic/);
  });

  it("removing a prepared action", async () => {
    await approve(await alertId("LS2-A-08-14", "RED_TRANSITION"));
    await expect(state.client!.query("DELETE FROM prepared_actions")).rejects.toThrow(/permission denied/);
    await expect(state.client!.query("UPDATE prepared_actions SET kind = 'TRANSITION_PLAN'")).rejects.toThrow(/permission denied/);
  });
});

describe("decideAlertAction", () => {
  const data = (f: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) fd.append(k, v);
    return fd;
  };
  it("reports what was prepared, puts errors next to the comment, and refuses a second decision", async () => {
    const { decideAlertAction } = await import("@/app/manager/actions");
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    const noComment = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "REJECT", comment: "" }));
    expect(noComment.fieldErrors?.comment).toMatch(/required to reject/);
    const ok = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "APPROVE", comment: "" }));
    expect(ok).toEqual({ ok: true, message: "Approved. Prepared: 60-day reassessment notice, 6-month transition plan." });
    const again = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "REJECT", comment: "Second thoughts on this." }));
    expect(again.fieldErrors?.form).toMatch(/Already approved by the Housing Manager/);
  });

  it("answers in BM when the screen is in Bahasa Malaysia (ticket 9)", async () => {
    const { decideAlertAction } = await import("@/app/manager/actions");
    acting.lang = "ms";
    try {
      const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
      const noComment = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "REJECT", comment: "" }));
      expect(noComment.fieldErrors?.comment).toBe("Ulasan sekurang-kurangnya 10 aksara diperlukan untuk menolak.");
      const ok = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "APPROVE", comment: "" }));
      expect(ok).toEqual({ ok: true, message: "Diluluskan. Disediakan: notis penilaian semula 60 hari, pelan peralihan 6 bulan." });
    } finally {
      acting.lang = "en";
    }
  });
  it("shows decided alerts with their decision and what was prepared", async () => {
    await approve(await alertId("LS2-A-08-14", "RED_TRANSITION"), "Signed off after the case meeting.");
    const { getAlerts, getDecidedAlerts } = await import("@/lib/records");
    expect(await getAlerts()).toHaveLength(3);
    const [d] = await getDecidedAlerts();
    expect(d.decision).toMatchObject({ status: "APPROVED", comment: "Signed off after the case meeting.", prepared: ["60-day reassessment notice", "6-month transition plan"] });
  });
});

describe("preparedFor", () => {
  it("matches the brief", () => {
    expect(preparedFor("RED_TRANSITION", "RED")).toEqual(["REASSESSMENT_NOTICE", "TRANSITION_PLAN"]);
    expect(preparedFor("ARREARS_ESCALATION", "PURPLE")).toEqual(["RECOVERY_CASE"]);
    expect(preparedFor("ARREARS_ESCALATION", "AMBER")).toEqual(["RESTRUCTURING_PLAN"]);
    expect(preparedFor("OVERRIDE_APPROVAL", "YELLOW")).toEqual([]);
  });
});

describe("review follow-ups", () => {
  it("a stale page approving an already-approved, now outdated override hears 'already decided'", async () => {
    await requestOverride();
    const id = await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL");
    await approve(id);
    await state.client!.exec("RESET ROLE");
    await state.client!.exec(
      "INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) SELECT tenant_id, '2027-Q1', income_sen, ekasih, arrears_sen, arrears_months FROM quarter_inputs WHERE quarter = '2026-Q4'",
    );
    await state.client!.exec("SET ROLE sprn_app");
    await runSync(state.db!);
    expect(await approve(id)).toMatchObject({ status: "already_decided", decision: "APPROVED" });
  });

  it("with two approved overrides on one result, the latest decision is displayed", async () => {
    await requestOverride({ proposedFlag: "GREEN" });
    await approve(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"));
    await new Promise((r) => setTimeout(r, 5)); // distinct decided_at
    await requestOverride({ proposedFlag: "AMBER" });
    await approve(await alertId("LS2-B-05-09", "OVERRIDE_APPROVAL"));
    const [c] = await q<{ display_flag: string }>(
      "SELECT c.display_flag FROM current_flags c JOIN tenants t ON t.id = c.tenant_id JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-B-05-09'",
    );
    expect(c.display_flag).toBe("AMBER");
  });

  it("an update to an alert must be its decision (no comment on an open alert)", async () => {
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    await expect(state.client!.query("UPDATE manager_alerts SET comment = 'Note on an open alert.' WHERE id = $1", [id])).rejects.toThrow(/must decide it/);
  });

  it("decided alerts on the Manager centre describe their own quarter after a newer sync", async () => {
    await approve(await alertId("LS2-B-11-02", "ARREARS_ESCALATION"));
    await state.client!.exec("RESET ROLE");
    await state.client!.exec(
      "INSERT INTO quarter_inputs (tenant_id, quarter, income_sen, ekasih, arrears_sen, arrears_months) SELECT tenant_id, '2027-Q1', income_sen, ekasih, 0, 0 FROM quarter_inputs WHERE quarter = '2026-Q4'",
    );
    await state.client!.exec("SET ROLE sprn_app");
    await runSync(state.db!); // arrears cleared in 2027-Q1
    const { getDecidedAlerts } = await import("@/lib/records");
    const [d] = await getDecidedAlerts();
    expect(d.summary).toMatch(/arrears now 9 months/); // the 2026-Q4 figures, not 2027-Q1's zero
  });
});

describe("decisions are the Housing Manager's (ticket 8)", () => {
  const data = (f: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) fd.append(k, v);
    return fd;
  };
  it("refuses the Officer (e.g. an old Manager tab after switching), saves nothing, no audit entry", async () => {
    const { decideAlertAction } = await import("@/app/manager/actions");
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    const auditBefore = (await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log"))[0].n;
    acting.role = "OFFICER";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const r = await decideAlertAction({ ok: false }, data({ alertId: id, decision: "APPROVE", comment: "" }));
      expect(r.fieldErrors?.form).toBe("Switch to the Housing Manager to decide this. Nothing was saved.");
      expect(warn).toHaveBeenCalledWith("[decision] refused: acting as OFFICER");
      const [a] = await q<{ status: string }>("SELECT status FROM manager_alerts WHERE id = $1", [id]);
      expect(a.status).toBe("OPEN");
      expect((await q<{ n: number }>("SELECT count(*)::int AS n FROM audit_log"))[0].n).toBe(auditBefore);
    } finally {
      acting.role = "MANAGER";
      warn.mockRestore();
    }
  });
  it("records the role the server checked", async () => {
    const { decideAlertAction } = await import("@/app/manager/actions");
    const id = await alertId("LS2-A-08-14", "RED_TRANSITION");
    await decideAlertAction({ ok: false }, data({ alertId: id, decision: "REJECT", comment: "Tenant is appealing the income figure." }));
    const [a] = await q<{ decided_role: string }>("SELECT decided_role FROM manager_alerts WHERE id = $1", [id]);
    const [e] = await q<{ actor_role: string }>("SELECT actor_role FROM audit_log WHERE entity_id = $1 AND action = 'ALERT_REJECTED'", [id]);
    expect([a.decided_role, e.actor_role]).toEqual(["MANAGER", "MANAGER"]);
  });
});
