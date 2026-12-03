// Saving and reading referrals (ticket 5). One transaction: the referral and its
// audit entry together. The agency comes from the flag shown for the tenant's
// latest saved result (an approved override counts).

import { and, desc, eq, sql } from "drizzle-orm";
import { writeAudit } from "@/db/audit";
import type { Db } from "@/db/connect";
import { isUniqueViolation } from "@/db/sync";
import { AGENCIES, DEFAULT_AGENCY } from "@/lib/flags";
import type { ReferralForm } from "@/lib/referrals";
import type { Agency, FlagStatus } from "@/types/sprn";
import { flagSnapshots, referrals, tenants, units } from "./schema";

export type SubmitReferralResult =
  | { status: "submitted"; referralId: string; agency: Agency; repeated: boolean }
  | { status: "not_found" }
  | { status: "no_referral_for_flag"; flag: FlagStatus | null }
  | { status: "bad_requests" }
  | { status: "flag_changed"; flag: FlagStatus | null }
  | { status: "stale_form" }
  | { status: "already_referred"; agency: Agency };

export async function submitReferral(db: Db, form: ReferralForm): Promise<SubmitReferralResult> {
  // A repeated submit (double click, retry) with the same key returns the saved referral.
  const existing = async () =>
    (
      await db
        .select({ id: referrals.id, agency: referrals.agency, unitCode: units.code })
        .from(referrals)
        .innerJoin(tenants, eq(referrals.tenantId, tenants.id))
        .innerJoin(units, eq(tenants.unitId, units.id))
        .where(eq(referrals.submitKey, form.submitKey))
    )[0];
  const repeat = (row: { id: string; agency: Agency; unitCode: string }): SubmitReferralResult =>
    row.unitCode === form.unitId.toUpperCase() ? { status: "submitted", referralId: row.id, agency: row.agency, repeated: true } : { status: "stale_form" };
  const already = await existing();
  if (already) return repeat(already);

  let agencyTried: Agency | null = null;
  try {
    return await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({ id: tenants.id })
        .from(tenants)
        .innerJoin(units, eq(tenants.unitId, units.id))
        .where(eq(units.code, form.unitId.toUpperCase()));
      if (!tenant) return { status: "not_found" };

      // The displayed flag: an approved override's, else the engine's (ticket 7, decision C).
      const [latest] = await tx
        .select({ id: flagSnapshots.id, flag: sql<FlagStatus>`effective_flag(${flagSnapshots.id})` })
        .from(flagSnapshots)
        .where(eq(flagSnapshots.tenantId, tenant.id))
        .orderBy(desc(flagSnapshots.quarter))
        .limit(1);
      // A sync since the pop-up opened may have changed the flag, and so the agency.
      if (!latest || latest.flag !== form.flagShown) return { status: "flag_changed", flag: latest?.flag ?? null };
      const agency = DEFAULT_AGENCY[latest.flag];
      if (!agency) return { status: "no_referral_for_flag", flag: latest.flag };
      agencyTried = agency;

      const allowed = new Set(AGENCIES[agency].requests.map((r) => r.code));
      const requests = [...new Set(form.requests)];
      if (!requests.every((r) => allowed.has(r))) return { status: "bad_requests" };

      const [saved] = await tx
        .insert(referrals)
        .values({
          tenantId: tenant.id,
          flagSnapshotId: latest.id,
          agency,
          requests,
          notes: form.notes,
          createdByRole: "OFFICER",
          submitKey: form.submitKey,
        })
        .returning({ id: referrals.id });
      await writeAudit(tx, {
        action: "REFERRAL_SUBMITTED",
        actorRole: "OFFICER",
        tenantId: tenant.id,
        entityType: "referrals",
        entityId: saved.id,
        detail: { agency },
      });
      return { status: "submitted", referralId: saved.id, agency, repeated: false };
    });
  } catch (err) {
    if (isUniqueViolation(err, "referrals_submit_key")) {
      const row = await existing();
      if (row) return repeat(row);
    }
    if (agencyTried && isUniqueViolation(err, "referrals_snapshot_agency")) return { status: "already_referred", agency: agencyTried };
    throw err;
  }
}

export interface StoredReferral {
  id: string;
  agency: Agency;
  requests: string[];
  quarter: string;
  createdAt: Date;
}

/** One unit's referrals, newest first, with the quarter of the flag each acted on. */
export async function loadReferrals(db: Db, unitCode: string): Promise<StoredReferral[]> {
  return db
    .select({
      id: referrals.id,
      agency: referrals.agency,
      requests: referrals.requests,
      quarter: flagSnapshots.quarter,
      createdAt: referrals.createdAt,
    })
    .from(referrals)
    .innerJoin(flagSnapshots, eq(referrals.flagSnapshotId, flagSnapshots.id))
    .innerJoin(tenants, eq(referrals.tenantId, tenants.id))
    .innerJoin(units, and(eq(tenants.unitId, units.id), eq(units.code, unitCode)))
    .orderBy(desc(referrals.createdAt));
}
