// Reads tenants, their quarter inputs and stored flag snapshots (as the app
// role; read-only). Money stays in sen and weights in tenths.

import { asc, eq, sql } from "drizzle-orm";
import { AGE_REFERENCE_YEAR } from "@/data/seed";
import type { FlagStatus, QuarterInput, Reason, SnapshotValues, TenantProfile } from "@/types/sprn";
import type { Db } from "./connect";
import { currentFlags, flagSnapshots, householdMembers, quarterInputs, tenants, units } from "./schema";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ROLE_ORDER = sql`CASE ${householdMembers.role} WHEN 'HEAD' THEN 0 WHEN 'SPOUSE' THEN 1 WHEN 'ADULT' THEN 2 ELSE 3 END`;

/** "2019-03-01" → "Mar 2019". */
export function formatLeaseStart(isoDate: string): string {
  const [year, month] = isoDate.split("-");
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

export interface TenantData {
  dbId: string; // tenants.id, for writes; never sent to the browser
  /** From current_flags: the latest stored result's quarter and the flag it is shown with. */
  display: { quarter: string; flag: FlagStatus; overridden: boolean } | null;
  profile: TenantProfile;
  inputs: QuarterInput[]; // oldest first
  snapshots: SnapshotValues[]; // stored only, oldest first
}

export async function loadTenantData(db: Db): Promise<TenantData[]> {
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

  const [members, inputs, snaps, shown] = await Promise.all([
    db
      .select({ tenantId: householdMembers.tenantId, role: householdMembers.role, birthYear: householdMembers.birthYear, oku: householdMembers.oku })
      .from(householdMembers)
      .orderBy(asc(householdMembers.tenantId), ROLE_ORDER, asc(householdMembers.birthYear)),
    db.select().from(quarterInputs).orderBy(asc(quarterInputs.tenantId), asc(quarterInputs.quarter)),
    db.select().from(flagSnapshots).orderBy(asc(flagSnapshots.tenantId), asc(flagSnapshots.quarter)),
    db.select().from(currentFlags),
  ]);
  const shownBy = new Map(shown.map((c) => [c.tenantId, c]));

  const group = <T extends { tenantId: string }>(xs: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of xs) m.set(x.tenantId, [...(m.get(x.tenantId) ?? []), x]);
    return m;
  };
  const membersBy = group(members);
  const inputsBy = group(inputs);
  const snapsBy = group(snaps);

  return rows.map((r) => {
    if (r.block !== "A" && r.block !== "B") throw new Error(`Unexpected block ${r.block} for unit ${r.code}`);
    const tenantInputs: QuarterInput[] = (inputsBy.get(r.tenantId) ?? []).map((i) => ({
      quarter: i.quarter,
      incomeSen: i.incomeSen,
      ekasih: i.ekasih,
      arrearsSen: i.arrearsSen,
      arrearsMonths: i.arrearsMonths,
    }));
    const inputFor = new Map(tenantInputs.map((i) => [i.quarter, i]));
    const c = shownBy.get(r.tenantId);
    return {
      dbId: r.tenantId,
      display: c ? { quarter: c.quarter, flag: c.displayFlag, overridden: c.displayFlag !== c.engineFlag } : null,
      profile: {
        id: r.code.toLowerCase(),
        unit: r.code,
        block: r.block,
        name: r.name,
        icRef: r.icRef,
        leaseStart: formatLeaseStart(r.leaseStart),
        monthlyRentSen: r.monthlyRentSen,
        declaredIncomeSen: r.declaredIncomeSen,
        declaredHouseholdSize: r.declaredHouseholdSize,
        members: (membersBy.get(r.tenantId) ?? []).map((m) => ({ role: m.role, age: AGE_REFERENCE_YEAR - m.birthYear, oku: m.oku })),
      },
      inputs: tenantInputs,
      snapshots: (snapsBy.get(r.tenantId) ?? []).map((s) => {
        const input = inputFor.get(s.quarter);
        if (!input) throw new Error(`Snapshot without inputs: ${r.code} ${s.quarter}`); // the FK makes this impossible
        return {
          quarter: s.quarter,
          flag: s.flag,
          pchiSen: s.pchiSen,
          quartersOverLimit: s.quartersOverLimit,
          reasons: s.reasons as Reason[],
          input,
          household: {
            adjustedSizeTenths: s.adjustedSizeTenths,
            vulnerabilityTenths: s.vulnerabilityTenths,
            adults: s.adults,
            children: s.children,
            okuMembers: s.okuMembers,
          },
          limitSen: s.limitSen,
          configVersion: s.configVersion,
        };
      }),
    };
  });
}
