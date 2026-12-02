// Runs before `next build` on Vercel (`vercel-build`). Only in a preview
// deployment (its own Neon branch) does it migrate and seed; production and
// every other build skip it, so production is migrated only by the owner.

import { describeError, directDatabaseUrl } from "@/db/connect";
import { runMigrations } from "@/db/migrate";
import { seed } from "./seed";

async function main() {
  if (process.env.VERCEL_ENV !== "preview") {
    console.log(`[preview-db] VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}: skipping migrate and seed`);
    return;
  }
  await runMigrations(directDatabaseUrl());
  console.log("[preview-db] migrations applied");
  await seed();
}

main().catch((err: unknown) => {
  console.error("[preview-db] failed:", describeError(err));
  process.exit(1);
});
