// Ticket 1 database tests, on PGlite (Postgres inside the test process).
// Migrations are the generated files in ./drizzle, exactly as Neon gets them.

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";
import { directDatabaseUrl, type Db } from "@/db/connect";
import * as schema from "@/db/schema";
import { assertSeedAllowed, leaseStartToDate, ringgitToSen, seedDatabase, toSeedRows } from "@/db/seed";
import { formatLeaseStart, loadTenantData } from "@/db/tenants";

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: "drizzle" });
  db = pg as unknown as Db;
  await seedDatabase(db, TENANTS);
});

afterAll(async () => {
  await client.close();
});

/** Runs `fn` as the app role, the way the server's pool does after `SET ROLE sprn_app`. */
async function asApp<T>(fn: () => Promise<T>): Promise<T> {
  await client.exec("SET ROLE sprn_app");
  try {
    return await fn();
  } finally {
    await client.exec("RESET ROLE");
  }
}

const sortByUnit = <T extends { unit: string }>(xs: T[]) => [...xs].sort((a, b) => a.unit.localeCompare(b.unit));
const sortMembers = <T extends { role: string; age: number }>(xs: T[]) =>
  [...xs].sort((a, b) => a.role.localeCompare(b.role) || a.age - b.age);

describe("migrations", () => {
  it("create sprn_app as a role that cannot log in", async () => {
    const res = await client.query<{ rolcanlogin: boolean }>("SELECT rolcanlogin FROM pg_roles WHERE rolname = 'sprn_app'");
    expect(res.rows).toEqual([{ rolcanlogin: false }]);
  });
});

describe("seed", () => {
  it("loads 12 units, tenants and their household members, converted to sen and birth years", async () => {
    const units = await client.query<{ code: string; block: string; floor: number; monthly_rent_sen: number }>(
      "SELECT code, block, floor, monthly_rent_sen FROM units ORDER BY code",
    );
    expect(units.rows).toHaveLength(12);
    expect(units.rows[0]).toEqual({ code: "LS2-A-01-02", block: "A", floor: 1, monthly_rent_sen: 12400 });

    const siti = await client.query<{ declared_income_sen: number; lease_start: Date; members: number[] }>(
      `SELECT t.declared_income_sen, t.lease_start::text AS lease_start,
              array_agg(m.birth_year ORDER BY m.birth_year) AS members
         FROM tenants t JOIN units u ON u.id = t.unit_id JOIN household_members m ON m.tenant_id = t.id
        WHERE u.code = 'LS2-A-03-07' GROUP BY t.id`,
    );
    expect(siti.rows[0]).toEqual({ declared_income_sen: 360000, lease_start: "2019-03-01", members: [1982, 1985, 2011, 2015, 2020] });
  });

  it("does nothing the second time (preview rebuilds)", async () => {
    expect(await seedDatabase(db, TENANTS)).toEqual({ tenants: 0, quarterInputs: 0, snapshots: 0, auditEntries: 0 });
    const res = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM tenants");
    expect(res.rows[0].n).toBe(12);
  });

  it("converts whole ringgit to sen and refuses fractions", () => {
    expect(ringgitToSen(124)).toBe(12400);
    expect(() => ringgitToSen(12.5)).toThrow();
    expect(() => ringgitToSen(-1)).toThrow();
  });

  it("converts lease labels to dates and back", () => {
    expect(leaseStartToDate("Dec 2014")).toBe("2014-12-01");
    expect(formatLeaseStart("2014-12-01")).toBe("Dec 2014");
    expect(() => leaseStartToDate("2014-12")).toThrow();
  });

  it("refuses production, even with ALLOW_SEED", () => {
    expect(() => assertSeedAllowed({ VERCEL_ENV: "production", ALLOW_SEED: "1" })).toThrow(/production/);
    expect(() => assertSeedAllowed({})).toThrow(/ALLOW_SEED/);
    expect(() => assertSeedAllowed({ VERCEL_ENV: "development" })).toThrow();
    expect(() => assertSeedAllowed({ VERCEL_ENV: "preview" })).not.toThrow();
    expect(() => assertSeedAllowed({ ALLOW_SEED: "1" })).not.toThrow();
  });

  it("with requireEmpty (the production demo seed), seeds all or nothing", async () => {
    const fresh = new PGlite();
    try {
      const pg = drizzle(fresh, { schema });
      await migrate(pg, { migrationsFolder: "drizzle" });
      const freshDb = pg as unknown as Db;
      const first = await seedDatabase(freshDb, TENANTS, PAST_AUDIT, SEEDED_SYNCS, { requireEmpty: true });
      expect(first.tenants).toBe(TENANTS.length);
      expect(first.auditEntries).toBe(PAST_AUDIT.length);
      await expect(seedDatabase(freshDb, TENANTS, PAST_AUDIT, SEEDED_SYNCS, { requireEmpty: true })).rejects.toThrow(
        /already has data \(units, quarter_inputs, sync_runs, flag_snapshots, audit_log\)/,
      );
    } finally {
      await fresh.close();
    }
  });
});

describe("the app role reads", () => {
  it("every tenant back exactly as seeded, in sen, with their four quarters of inputs", async () => {
    const loaded = await asApp(() => loadTenantData(db));
    expect(loaded.map((t) => t.profile.unit)).toEqual(TENANTS.map((t) => t.unit).sort());
    for (const seed of sortByUnit(TENANTS)) {
      const t = loaded.find((x) => x.profile.unit === seed.unit)!;
      const rows = toSeedRows(seed);
      expect(t.profile).toEqual({
        id: seed.id,
        unit: seed.unit,
        block: seed.block,
        name: seed.name,
        icRef: seed.icRef,
        leaseStart: seed.leaseStart,
        monthlyRentSen: seed.monthlyRentRM * 100,
        declaredIncomeSen: seed.declaredIncomeRM * 100,
        declaredHouseholdSize: seed.declaredHouseholdSize,
        members: expect.any(Array),
      });
      expect(sortMembers(t.profile.members)).toEqual(sortMembers(seed.members));
      expect(t.inputs).toEqual(rows.quarters);
    }
  });

  it("household members in head, spouse, adult, child order", async () => {
    const [ninth] = (await asApp(() => loadTenantData(db))).filter((t) => t.profile.unit === "LS2-B-05-09");
    expect(ninth.profile.members.map((m) => m.role)).toEqual(["HEAD", "ADULT", "CHILD", "CHILD", "CHILD", "CHILD"]);
  });
});

describe("the app role cannot", () => {
  const denied = /permission denied/;
  it("insert, update or delete units", async () => {
    await asApp(async () => {
      await expect(client.query("INSERT INTO units (code, block, floor, monthly_rent_sen) VALUES ('LS2-C-01-01', 'C', 1, 12400)")).rejects.toThrow(denied);
      await expect(client.query("UPDATE units SET monthly_rent_sen = 1")).rejects.toThrow(denied);
      await expect(client.query("DELETE FROM units")).rejects.toThrow(denied);
    });
  });
  it("insert, update or delete tenants", async () => {
    await asApp(async () => {
      await expect(client.query("UPDATE tenants SET name = 'x'")).rejects.toThrow(denied);
      await expect(client.query("DELETE FROM tenants")).rejects.toThrow(denied);
    });
  });
  it("insert a tenant", async () => {
    await asApp(async () => {
      const unit = await client.query<{ id: string }>("SELECT id FROM units WHERE code = 'LS2-A-03-07'");
      await expect(
        client.query(
          "INSERT INTO tenants (unit_id, name, ic_ref, lease_start, declared_income_sen, declared_household_size) VALUES ($1, 'X', 'SYN-9999-xxxx', '2020-01-01', 0, 1)",
          [unit.rows[0].id],
        ),
      ).rejects.toThrow(denied);
    });
  });
  it("truncate any table, even household_members", async () => {
    await asApp(async () => {
      await expect(client.query("TRUNCATE household_members")).rejects.toThrow(denied);
      await expect(client.query("TRUNCATE units CASCADE")).rejects.toThrow(denied);
    });
  });
  it("create a table", async () => {
    await asApp(async () => {
      await expect(client.query("CREATE TABLE sneaky (id int)")).rejects.toThrow(denied);
    });
  });
  it("disable a trigger or alter a table", async () => {
    await asApp(async () => {
      await expect(client.query("ALTER TABLE household_members DISABLE TRIGGER ALL")).rejects.toThrow(/must be owner/);
    });
  });
});

describe("the app role can replace a household (the sync, later)", () => {
  it("delete and re-insert members, inside a transaction", async () => {
    await asApp(async () => {
      await client.exec("BEGIN");
      const t = await client.query<{ id: string }>("SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = 'LS2-A-10-05'");
      const id = t.rows[0].id;
      await client.query("DELETE FROM household_members WHERE tenant_id = $1", [id]);
      await client.query("INSERT INTO household_members (tenant_id, role, birth_year) VALUES ($1, 'HEAD', 1997)", [id]);
      const n = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM household_members WHERE tenant_id = $1", [id]);
      expect(n.rows[0].n).toBe(1);
      await client.exec("ROLLBACK");
    });
  });
});

describe("the database refuses", () => {
  const tenantId = async (code: string) =>
    (await client.query<{ id: string }>("SELECT t.id FROM tenants t JOIN units u ON u.id = t.unit_id WHERE u.code = $1", [code])).rows[0].id;

  it("an IC reference that is not a masked synthetic one", async () => {
    await expect(client.query("UPDATE tenants SET ic_ref = 'ABC-1234-xxxx'")).rejects.toThrow(/tenants_ic_ref_synthetic/);
    await expect(client.query("UPDATE tenants SET ic_ref = 'SYN-0307-1234'")).rejects.toThrow(/tenants_ic_ref_synthetic/);
  });
  it("a second head of household", async () => {
    const id = await tenantId("LS2-A-03-07");
    await expect(
      client.query("INSERT INTO household_members (tenant_id, role, birth_year) VALUES ($1, 'HEAD', 1980)", [id]),
    ).rejects.toThrow(/household_members_one_head/);
  });
  it("a second tenant in one unit", async () => {
    const unit = await client.query<{ id: string }>("SELECT id FROM units WHERE code = 'LS2-A-03-07'");
    await expect(
      client.query(
        "INSERT INTO tenants (unit_id, name, ic_ref, lease_start, declared_income_sen, declared_household_size) VALUES ($1, 'X', 'SYN-9999-xxxx', '2020-01-01', 0, 1)",
        [unit.rows[0].id],
      ),
    ).rejects.toThrow(/tenants_unit_id_unique/);
  });
  it("zero rent, negative income, an empty household and an unknown role", async () => {
    await expect(client.query("UPDATE units SET monthly_rent_sen = 0")).rejects.toThrow(/units_monthly_rent_sen_positive/);
    await expect(client.query("UPDATE tenants SET declared_income_sen = -1")).rejects.toThrow(/nonneg/);
    await expect(client.query("UPDATE tenants SET declared_household_size = 0")).rejects.toThrow(/household_size_min/);
    await expect(client.query("UPDATE household_members SET role = 'LODGER'")).rejects.toThrow(/household_members_role/);
  });
});

describe("connection string", () => {
  it("must be the direct Neon host, because SET ROLE is per session", () => {
    expect(() => directDatabaseUrl({})).toThrow(/not set/);
    expect(() => directDatabaseUrl({ DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/db" })).toThrow(/pooler/);
    expect(directDatabaseUrl({ DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/db" })).toContain("ep-x.");
  });
});

describe("seed rows", () => {
  it("parse block and floor from the unit code", () => {
    expect(toSeedRows(TENANTS[0]).unit).toEqual({ code: "LS2-A-03-07", block: "A", floor: 3, monthlyRentSen: 12400 });
  });
  it("store no age, only a birth year", () => {
    expect(toSeedRows(TENANTS[0]).members[0]).toEqual({ role: "HEAD", birthYear: 1985, oku: false });
  });
});
