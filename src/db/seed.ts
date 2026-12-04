// Loads the 12 synthetic tenants (src/data/seed.ts) into units, tenants and
// household_members, and the earlier audit entries into audit_log. Converts ringgit to integer sen and ages to birth years.
// Never runs in a Vercel production build. Production gets the demo data only
// through the owner-run "Seed production with demo data" GitHub Action (ticket 10, E).

import { count, eq } from "drizzle-orm";
import { AGE_REFERENCE_YEAR, type SeedAuditEntry } from "@/data/seed";
import type { AuditInput } from "@/lib/audit";
import { insertSeedAudit } from "./audit";
import { classifyHistory } from "@/lib/statusEngine";
import type { QuarterInput, SnapshotValues, TenantSeed } from "@/types/sprn";
import type { Db } from "./connect";
import { auditLog, flagSnapshots, householdMembers, quarterInputs, syncRuns, tenants, units } from "./schema";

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
    quarters: seed.quarters.map(
      (q): QuarterInput => ({
        quarter: q.quarter,
        incomeSen: ringgitToSen(q.incomeRM),
        ekasih: seed.ekasih,
        arrearsSen: ringgitToSen(q.arrearsRM),
        arrearsMonths: q.arrearsMonths,
      }),
    ),
  };
}

/** One flag_snapshots row from the engine's result (shared with the sync in ticket 4). */
export function snapshotRow(s: SnapshotValues, tenantId: string, syncRunId: string) {
  return {
    tenantId,
    quarter: s.quarter,
    syncRunId,
    incomeSen: s.input.incomeSen,
    adjustedSizeTenths: s.household.adjustedSizeTenths,
    vulnerabilityTenths: s.household.vulnerabilityTenths,
    arrearsMonths: s.input.arrearsMonths,
    adults: s.household.adults,
    children: s.household.children,
    okuMembers: s.household.okuMembers,
    limitSen: s.limitSen,
    configVersion: s.configVersion,
    pchiSen: s.pchiSen,
    quartersOverLimit: s.quartersOverLimit,
    flag: s.flag,
    reasons: s.reasons,
  };
}

/**
 * Throws unless seeding is clearly allowed: a Vercel preview, or a deliberate
 * run with ALLOW_SEED=1 (by hand against a Neon branch, or the owner-run
 * production demo workflow). A Vercel production build is always refused.
 */
export function assertSeedAllowed(env: Env = process.env): void {
  if (env.VERCEL_ENV === "production") throw new Error("Refusing to seed: VERCEL_ENV is production.");
  if (env.VERCEL_ENV === "preview") return;
  if (env.ALLOW_SEED === "1") return;
  throw new Error("Refusing to seed: not a Vercel preview. To seed a Neon branch by hand, set ALLOW_SEED=1.");
}

/**
 * Loads the demo data in one transaction. Each part is skipped if its table
 * already has rows, so a preview rebuild after a new migration adds only what
 * is new (e.g. the audit entries on a branch seeded before ticket 2).
 * With `requireEmpty` (the production demo seed, ticket 10) it refuses, and
 * changes nothing, unless every table it writes is empty: all or nothing.
 */
export async function seedDatabase(
  db: Db,
  seeds: TenantSeed[],
  pastAudit: SeedAuditEntry[] = [],
  syncs: readonly { quarter: string; at: string }[] = [],
  options: { requireEmpty?: boolean } = {},
): Promise<{ tenants: number; quarterInputs: number; snapshots: number; auditEntries: number }> {
  const rows = seeds.map(toSeedRows);
  return db.transaction(async (tx) => {
    if (options.requireEmpty) {
      const tables = { units, quarter_inputs: quarterInputs, sync_runs: syncRuns, flag_snapshots: flagSnapshots, audit_log: auditLog };
      const filled: string[] = [];
      for (const [name, table] of Object.entries(tables)) {
        const [{ n }] = await tx.select({ n: count() }).from(table);
        if (n > 0) filled.push(name);
      }
      if (filled.length) throw new Error(`Refusing to seed: the database already has data (${filled.join(", ")}). Nothing was changed.`);
    }
    let tenantCount = 0;
    const [{ n: unitCount }] = await tx.select({ n: count() }).from(units);
    if (unitCount === 0) {
      for (const row of rows) {
        const [unit] = await tx.insert(units).values(row.unit).returning({ id: units.id });
        const [tenant] = await tx
          .insert(tenants)
          .values({ ...row.tenant, unitId: unit.id })
          .returning({ id: tenants.id });
        await tx.insert(householdMembers).values(row.members.map((m) => ({ ...m, tenantId: tenant.id })));
      }
      tenantCount = rows.length;
    }

    // Unit code → tenant id, for the parts below.
    const ids = new Map(
      (await tx.select({ code: units.code, id: tenants.id }).from(tenants).innerJoin(units, eq(tenants.unitId, units.id))).map(
        (r) => [r.code, r.id],
      ),
    );
    const tenantId = (code: string) => {
      const id = ids.get(code);
      if (!id) throw new Error(`Seed refers to unknown unit ${code}`);
      return id;
    };

    let inputCount = 0;
    const [{ n: inputRows }] = await tx.select({ n: count() }).from(quarterInputs);
    if (inputRows === 0) {
      for (const row of rows) {
        const values = row.quarters.map((q) => ({ ...q, tenantId: tenantId(row.unit.code) }));
        await tx.insert(quarterInputs).values(values);
        inputCount += values.length;
      }
    }

    let snapshotCount = 0;
    const [{ n: runRows }] = await tx.select({ n: count() }).from(syncRuns);
    if (runRows === 0 && syncs.length > 0) {
      const runIds = new Map<string, string>();
      for (const s of syncs) {
        const at = new Date(s.at);
        const [run] = await tx
          .insert(syncRuns)
          .values({ quarter: s.quarter, runByRole: "OFFICER", startedAt: at, finishedAt: at })
          .returning({ id: syncRuns.id });
        runIds.set(s.quarter, run.id);
      }
      for (const row of rows) {
        const synced = row.quarters.filter((q) => runIds.has(q.quarter));
        for (const snap of classifyHistory(synced, row.members)) {
          await tx.insert(flagSnapshots).values(snapshotRow(snap, tenantId(row.unit.code), runIds.get(snap.quarter)!));
          snapshotCount += 1;
        }
      }
    }

    let auditCount = 0;
    const [{ n: auditRows }] = await tx.select({ n: count() }).from(auditLog);
    if (auditRows === 0 && pastAudit.length > 0) {
      for (const { unit, at, ...entry } of pastAudit) {
        await insertSeedAudit(tx, { ...entry, tenantId: unit ? tenantId(unit) : null } as AuditInput, new Date(at));
        auditCount += 1;
      }
    }
    return { tenants: tenantCount, quarterInputs: inputCount, snapshots: snapshotCount, auditEntries: auditCount };
  });
}
