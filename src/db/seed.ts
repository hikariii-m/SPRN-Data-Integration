// Loads the 12 synthetic tenants (src/data/seed.ts) into units, tenants and
// household_members. Converts ringgit to integer sen and ages to birth years.
// Never runs against production (DATABASE.md, "Seed and demo").

import { count } from "drizzle-orm";
import { AGE_REFERENCE_YEAR } from "@/data/seed";
import type { TenantSeed } from "@/types/sprn";
import type { Db } from "./connect";
import { householdMembers, tenants, units } from "./schema";

type Env = Record<string, string | undefined>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Whole ringgit → integer sen. Refuses anything that is not a whole, non-negative ringgit amount. */
export function ringgitToSen(rm: number): number {
  if (!Number.isInteger(rm) || rm < 0) throw new Error(`Expected whole ringgit, got ${rm}`);
  return rm * 100;
}

/** "Mar 2019" → "2019-03-01". */
export function leaseStartToDate(label: string): string {
  const match = /^([A-Z][a-z]{2}) (\d{4})$/.exec(label);
  const month = match ? MONTHS.indexOf(match[1] as (typeof MONTHS)[number]) : -1;
  if (!match || month < 0) throw new Error(`Unrecognised lease start "${label}"`);
  return `${match[2]}-${String(month + 1).padStart(2, "0")}-01`;
}

/** "LS2-A-03-07" → { block: "A", floor: 3 }. */
export function parseUnitCode(code: string): { block: string; floor: number } {
  const match = /^LS2-([A-Z])-(\d{2})-(\d{2})$/.exec(code);
  if (!match) throw new Error(`Unrecognised unit code "${code}"`);
  return { block: match[1], floor: Number(match[2]) };
}

export function toSeedRows(seed: TenantSeed) {
  const { block, floor } = parseUnitCode(seed.unit);
  return {
    unit: { code: seed.unit, block, floor, monthlyRentSen: ringgitToSen(seed.monthlyRentRM) },
    tenant: {
      name: seed.name,
      icRef: seed.icRef,
      leaseStart: leaseStartToDate(seed.leaseStart),
      declaredIncomeSen: ringgitToSen(seed.declaredIncomeRM),
      declaredHouseholdSize: seed.declaredHouseholdSize,
    },
    members: seed.members.map((m) => ({ role: m.role, birthYear: AGE_REFERENCE_YEAR - m.age, oku: m.oku })),
  };
}

/**
 * Throws unless seeding is clearly allowed: a Vercel preview, or a person
 * running it by hand against a Neon branch with ALLOW_SEED=1. Production is
 * always refused, even with ALLOW_SEED.
 */
export function assertSeedAllowed(env: Env = process.env): void {
  if (env.VERCEL_ENV === "production") throw new Error("Refusing to seed: VERCEL_ENV is production.");
  if (env.VERCEL_ENV === "preview") return;
  if (env.ALLOW_SEED === "1") return;
  throw new Error("Refusing to seed: not a Vercel preview. To seed a Neon branch by hand, set ALLOW_SEED=1.");
}

/** Inserts everything in one transaction. Does nothing if units already exist (preview rebuilds). */
export async function seedDatabase(db: Db, seeds: TenantSeed[]): Promise<{ inserted: number }> {
  const rows = seeds.map(toSeedRows);
  return db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: count() }).from(units);
    if (n > 0) return { inserted: 0 };
    for (const row of rows) {
      const [unit] = await tx.insert(units).values(row.unit).returning({ id: units.id });
      const [tenant] = await tx
        .insert(tenants)
        .values({ ...row.tenant, unitId: unit.id })
        .returning({ id: tenants.id });
      await tx.insert(householdMembers).values(row.members.map((m) => ({ ...m, tenantId: tenant.id })));
    }
    return { inserted: rows.length };
  });
}
