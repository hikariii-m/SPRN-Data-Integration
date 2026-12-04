// `npm run db:seed`: loads the synthetic demo tenants. Refuses a Vercel production
// build; otherwise it needs ALLOW_SEED=1 and DATABASE_URL_UNPOOLED (a Neon branch,
// or production through the owner-run "Seed production with demo data" Action).

import { createOwnerPool, describeError, directDatabaseUrl, drizzleFor } from "@/db/connect";
import { assertSeedAllowed, seedDatabase } from "@/db/seed";
import { PAST_AUDIT, SEEDED_SYNCS, TENANTS } from "@/data/seed";

export async function seed(): Promise<void> {
  assertSeedAllowed();
  const pool = createOwnerPool(directDatabaseUrl());
  try {
    // The production demo workflow sets SEED_REQUIRE_EMPTY=1: all of the demo data or none of it.
    const requireEmpty = process.env.SEED_REQUIRE_EMPTY === "1";
    const r = await seedDatabase(drizzleFor(pool), TENANTS, PAST_AUDIT, SEEDED_SYNCS, { requireEmpty });
    console.log(
      `[seed] inserted ${r.tenants} tenants, ${r.quarterInputs} quarter inputs, ${r.snapshots} snapshots, ${r.auditEntries} audit entries (0 = already seeded)`,
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith("seed.ts")) {
  seed().catch((err: unknown) => {
    console.error("[seed] failed:", describeError(err));
    process.exit(1);
  });
}
