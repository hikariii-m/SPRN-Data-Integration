// Reads units, tenants and household members from the database and joins on the
// quarter data that stays in memory until ticket 3 (matched by unit code).
// Runs as the app role; read-only.

import { asc, eq, sql } from "drizzle-orm";
import { AGE_REFERENCE_YEAR } from "@/data/seed";
import type { TenantSeed } from "@/types/sprn";
import type { Db } from "./connect";
import { householdMembers, tenants, units } from "./schema";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ROLE_ORDER = sql`CASE ${householdMembers.role} WHEN 'HEAD' THEN 0 WHEN 'SPOUSE' THEN 1 WHEN 'ADULT' THEN 2 ELSE 3 END`;

/** "2019-03-01" → "Mar 2019". */
export function formatLeaseStart(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

/**
 * Integer sen → ringgit, for display only: the UI prototype still works in
 * ringgit and neither value feeds a flag. Ticket 3 moves the engine and its
 * inputs to integer sen, after which nothing converts back except formatting.
 */
const senToRinggit = (sen: number) => sen / 100;

/** Quarter data still lives in memory: the agency inputs for one unit code. */
export type MemoryQuarters = Pick<TenantSeed, "unit" | "ekasih" | "quarters">;

export async function loadTenantSeeds(db: Db, memory: MemoryQuarters[]): Promise<TenantSeed[]> {
  const rows = await db
    .select({
      tenantId: tenants.id,
      code: units.code,
      block: units.block,
      monthlyRentSen: units.monthlyRentSen,
      name: tenants.name,
      icRef: tenants.icRef,
      leaseStart: tenants.leaseStart,
      declaredIncomeSen: tenants.declaredIncomeSen,
      declaredHouseholdSize: tenants.declaredHouseholdSize,
    })
    .from(tenants)
    .innerJoin(units, eq(tenants.unitId, units.id))
    .orderBy(asc(units.code));

  const members = await db
    .select({
      tenantId: householdMembers.tenantId,
      role: householdMembers.role,
      birthYear: householdMembers.birthYear,
      oku: householdMembers.oku,
    })
    .from(householdMembers)
    .orderBy(asc(householdMembers.tenantId), ROLE_ORDER, asc(householdMembers.birthYear));

  const quartersByCode = new Map(memory.map((m) => [m.unit, m]));

  return rows.map((r) => {
    const q = quartersByCode.get(r.code);
    if (!q) throw new Error(`No quarter data for unit ${r.code}`);
    if (r.block !== "A" && r.block !== "B") throw new Error(`Unexpected block ${r.block} for unit ${r.code}`);
    return {
      id: r.code.toLowerCase(),
      unit: r.code,
      block: r.block,
      name: r.name,
      icRef: r.icRef,
      leaseStart: formatLeaseStart(r.leaseStart),
      monthlyRentRM: senToRinggit(r.monthlyRentSen),
      declaredIncomeRM: senToRinggit(r.declaredIncomeSen),
      declaredHouseholdSize: r.declaredHouseholdSize,
      members: members
        .filter((m) => m.tenantId === r.tenantId)
        .map((m) => ({ role: m.role, age: AGE_REFERENCE_YEAR - m.birthYear, oku: m.oku })),
      ekasih: q.ekasih,
      quarters: q.quarters,
    };
  });
}
