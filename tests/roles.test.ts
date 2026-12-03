// Ticket 8: who may do what, and the role switch's cookie.

import { describe, expect, it, vi } from "vitest";
import { can, parseRole, ROLE_COOKIE, wrongRoleMessage } from "@/lib/roles";

const jar = vi.hoisted(() => ({ set: [] as [string, string, Record<string, unknown>][] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: (name: string, value: string, opts: Record<string, unknown>) => jar.set.push([name, value, opts]) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

describe("who may do what (decision A)", () => {
  it("the Officer syncs, refers and requests overrides; only the Housing Manager decides", () => {
    expect(["sync", "refer", "override", "decide"].map((a) => can("OFFICER", a as never))).toEqual([true, true, true, false]);
    expect(["sync", "refer", "override", "decide"].map((a) => can("MANAGER", a as never))).toEqual([false, false, false, true]);
  });
  it("tells a refused person which role to switch to", () => {
    expect(wrongRoleMessage("decide")).toBe("Switch to the Housing Manager to decide this. Nothing was saved.");
    expect(wrongRoleMessage("sync")).toBe("Switch to the Officer to run the sync. Nothing was saved.");
  });
});

describe("the role cookie (decision B)", () => {
  it("defaults to the Officer, and accepts nothing but the two roles", () => {
    expect(parseRole(undefined)).toBe("OFFICER");
    expect(parseRole("MANAGER")).toBe("MANAGER");
    for (const v of ["manager", "ADMIN", "", "MANAGER ", "OFFICER;MANAGER"]) expect(parseRole(v)).toBe("OFFICER");
  });
  it("is set by the switch as an httpOnly, same-site cookie, and an unknown value falls back to Officer", async () => {
    const { setRoleAction } = await import("@/app/role/actions");
    const fd = (role: string) => {
      const f = new FormData();
      f.append("role", role);
      return f;
    };
    await setRoleAction(fd("MANAGER"));
    await setRoleAction(fd("SUPERUSER"));
    expect(jar.set.map(([n, v]) => [n, v])).toEqual([[ROLE_COOKIE, "MANAGER"], [ROLE_COOKIE, "OFFICER"]]);
    expect(jar.set[0][2]).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    expect(jar.set[0][2].secure).toBe(process.env.NODE_ENV === "production"); // https-only on Vercel
  });
});

describe("override warning on sync alerts (decision C)", () => {
  it("warns on an open alert for the latest result when an approved override shows another flag", async () => {
    const { overrideWarning } = await import("@/lib/overrideWarning");
    const alert = { kind: "RED_TRANSITION", quarter: "2026-Q4" } as Parameters<typeof overrideWarning>[0];
    const shown = { flag: "GREEN" as const, overridden: true };
    expect(overrideWarning(alert, shown, { flag: "RED" }, "2026-Q4")).toBe(
      "Displayed flag is Green after an approved override (engine: Red). Approving still prepares the 60-day reassessment notice and 6-month transition plan.",
    );
    expect(overrideWarning(alert, { flag: "RED", overridden: false }, { flag: "RED" }, "2026-Q4")).toBeUndefined();
    expect(overrideWarning(alert, shown, { flag: "RED" }, "2027-Q1")).toBeUndefined(); // older alert: the override is for a newer result
    expect(overrideWarning({ ...alert, kind: "OVERRIDE_APPROVAL" }, shown, { flag: "RED" }, "2026-Q4")).toBeUndefined();
  });
});
