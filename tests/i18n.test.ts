// Ticket 9: the Bahasa Malaysia / English switch. Both word lists match phrase
// for phrase, every stored code reads in both languages, and the switch's
// cookie holds only a language code.

import { describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/en";
import { ms } from "@/i18n/ms";
import { dict, LANG_COOKIE, localMonthYear, parseLang } from "@/i18n";
import { AUDIT_ACTIONS, PREPARED_KINDS } from "@/db/schema";
import { describeAudit, formatAuditTime } from "@/lib/audit";
import { AGENCIES, FLAG_ORDER, requestLabel } from "@/lib/flags";
import { describeReason } from "@/lib/reasons";
import { syncNotice } from "@/lib/syncNotice";
import { wrongRoleMessage } from "@/lib/roles";
import type { Agency, Reason, ReasonCode } from "@/types/sprn";

const jar = vi.hoisted(() => ({ set: [] as [string, string, Record<string, unknown>][] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: (name: string, value: string, opts: Record<string, unknown>) => jar.set.push([name, value, opts]) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

/** Every leaf of a dictionary as path → kind (string, function arity, array length). */
function shape(value: unknown, path = ""): Record<string, string> {
  if (typeof value === "string") return { [path]: value.trim() === "" ? "EMPTY" : "string" };
  if (typeof value === "function") return { [path]: `fn/${value.length}` };
  if (Array.isArray(value)) return { [path]: `array/${value.length}`, ...Object.assign({}, ...value.map((v, i) => shape(v, `${path}[${i}]`))) };
  if (value && typeof value === "object") return Object.assign({}, ...Object.entries(value).map(([k, v]) => shape(v, path ? `${path}.${k}` : k)));
  return { [path]: typeof value };
}

const REASON_CODES: ReasonCode[] = [
  "ARREARS_OVER_LIMIT",
  "ALSO_MEETS_RED",
  "ARREARS_AT_OR_UNDER_LIMIT",
  "OVER_LIMIT_STREAK",
  "OVER_LIMIT_FIRST",
  "NEAR_LIMIT",
  "BELOW_LIMIT",
];

describe("the two word lists (decision A)", () => {
  it("have exactly the same phrases, none empty", () => {
    const a = shape(en);
    const b = shape(ms);
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    expect(b).toEqual(a);
    expect(Object.values(a)).not.toContain("EMPTY");
  });

  it("carry the same figures and names in every BM sentence as in English", () => {
    // Each phrase is called with markers; a BM phrase that drops an argument (a quarter, an amount) fails here.
    const walk = (a: unknown, b: unknown, path: string) => {
      if (typeof a === "function" && typeof b === "function") {
        const args = Array.from({ length: a.length }, (_, i) => `§${i}§`);
        const found = (out: unknown) => args.filter((x) => JSON.stringify(out).includes(x));
        expect(found(b(...args)), path).toEqual(found(a(...args)));
      } else if (a && typeof a === "object") {
        for (const k of Object.keys(a)) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
      }
    };
    walk(en, ms, "t");
  });

  it("name every agency request code the database accepts, in both languages", () => {
    for (const agency of Object.keys(AGENCIES) as Agency[]) {
      const codes = AGENCIES[agency].requests.map((r) => r.code).sort();
      expect(Object.keys(en.agencies[agency].requests).sort()).toEqual(codes);
      expect(Object.keys(ms.agencies[agency].requests).sort()).toEqual(codes);
      for (const code of codes) expect(requestLabel(agency, code, ms)).not.toBe(code);
    }
    expect(requestLabel("EKASIH_JKM", "constructor", ms)).toBe("constructor"); // never reaches Object.prototype
  });

  it("use the owner's terms for the Manager centre and the sync, and keep agency acronyms", () => {
    expect(ms.layout.nav.manager).toBe("Pusat Pengurusan");
    expect(ms.syncButton.idle).toMatch(/Kemaskini Data/);
    expect(ms.agencies.EKASIH_JKM.name).toBe(en.agencies.EKASIH_JKM.name);
    for (const f of FLAG_ORDER) expect(ms.flags[f].label).not.toBe(en.flags[f].label);
  });
});

describe("stored codes read in both languages (decision C)", () => {
  it("every reason code has a sentence, different in BM", () => {
    for (const code of REASON_CODES) {
      const r: Reason = { code, pchiSen: 123456, arrearsMonths: 2, quartersOverLimit: 2, bandPercent: 10 };
      expect(describeReason(r, en)).not.toBe(en.reasons.unavailable);
      expect(describeReason(r, ms)).not.toBe(ms.reasons.unavailable);
      expect(describeReason(r, ms)).not.toBe(describeReason(r, en));
      // The same figures appear in both languages.
      if (describeReason(r, en).includes("RM 1,234.56")) expect(describeReason(r, ms)).toContain("RM 1,234.56");
    }
    expect(describeReason({ code: "OVER_LIMIT_FIRST", quartersOverLimit: 1 }, ms)).toBe(
      "PCHI melebihi had selama 1 suku tahun setakat ini: pantau sebelum penilaian semula.",
    );
  });

  it("every audit action reads in BM from the same stored detail", () => {
    const samples: Record<(typeof AUDIT_ACTIONS)[number], unknown> = {
      SYNC_COMPLETED: { from: "2026-Q3", to: "2026-Q4", flagChanges: 4, alertsRaised: 1 },
      FLAG_CHANGED: { quarter: "2026-Q4", from: "GREEN", to: "AMBER" },
      ALERT_RAISED: { kind: "RED_TRANSITION" },
      REFERRAL_SUBMITTED: { agency: "LHDN_PADU" },
      OVERRIDE_REQUESTED: { engineFlag: "YELLOW", proposedFlag: "GREEN" },
      ALERT_APPROVED: { kind: "RED_TRANSITION", prepared: [...PREPARED_KINDS] },
      ALERT_REJECTED: { kind: "OVERRIDE_APPROVAL" },
    };
    for (const action of AUDIT_ACTIONS) {
      const bm = describeAudit(action, samples[action], ms);
      expect(bm).not.toBe(ms.audit.unavailable);
      expect(bm).not.toBe(describeAudit(action, samples[action], en));
    }
    expect(describeAudit("FLAG_CHANGED", samples.FLAG_CHANGED, ms)).toBe("Hijau → Ambar (2026-Q4).");
    expect(describeAudit("SOMETHING_NEW", {}, ms)).toBe("Entri tidak dikenali.");
  });

  it("dates use Malay day and month names, still in Malaysia time", () => {
    const at = new Date("2026-12-01T01:12:00Z");
    expect(formatAuditTime(at)).toBe("Tue 1 Dec 2026, 09:12");
    expect(formatAuditTime(at, ms)).toBe("Sel 1 Dis 2026, 09:12");
    expect(formatAuditTime(new Date("2026-08-02T00:00:00Z"), ms)).toBe("Ahd 2 Ogo 2026, 08:00");
    expect(localMonthYear("Mar 2019", "ms")).toBe("Mac 2019");
    expect(localMonthYear("Mar 2019", "en")).toBe("Mar 2019");
    expect(localMonthYear("not a date", "ms")).toBe("not a date");
  });

  it("refusals and sync notices read in BM", () => {
    expect(wrongRoleMessage("decide", ms)).toBe("Tukar kepada Pengurus Perumahan untuk membuat keputusan ini. Tiada apa-apa yang disimpan.");
    expect(syncNotice("wrong_role", ms)?.text()).toMatch(/Tukar kepada Pegawai/);
    expect(syncNotice("constructor", ms)).toBeUndefined();
  });
});

describe("the language switch (decisions A, B, E)", () => {
  it("defaults to English and accepts only the two codes", () => {
    expect(parseLang(undefined)).toBe("en");
    expect(parseLang("ms")).toBe("ms");
    for (const v of ["MS", "bm", "en-GB", "", "ms;en", "constructor"]) expect(parseLang(v)).toBe("en");
    expect(dict("ms")).toBe(ms);
    expect(dict("en")).toBe(en);
  });

  it("stores the choice in an httpOnly cookie holding only a language code", async () => {
    const { setLangAction } = await import("@/app/lang/actions");
    const fd = new FormData();
    fd.set("lang", "ms");
    await setLangAction(fd);
    fd.set("lang", "<script>");
    await setLangAction(fd);
    expect(jar.set.map(([name, value]) => [name, value])).toEqual([
      [LANG_COOKIE, "ms"],
      [LANG_COOKIE, "en"],
    ]);
    expect(jar.set[0][2]).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });
});
