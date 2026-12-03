// Runs before `next build` on Vercel (`vercel-build`). Only in a preview
// deployment does it migrate and seed, and only on the shared "preview" Neon
// branch, never production (guard below). Production and every other build
// skip it, so production is migrated only by the owner.

import { describeError, directDatabaseUrl } from "@/db/connect";
import { runMigrations } from "@/db/migrate";
import { assertPreviewDatabaseIsNotProduction } from "@/db/previewGuard";
import { seed } from "./seed";

async function main() {
  if (process.env.VERCEL_ENV !== "preview") {
    console.log(`[preview-db] VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}: skipping migrate and seed`);
    return;
  }
  assertPreviewDatabaseIsNotProduction(process.env);
  await runMigrations(directDatabaseUrl());
  console.log("[preview-db] migrations applied");
  await seed();
}

main().catch((err: unknown) => {
  console.error("[preview-db] failed:", describeError(err));
  process.exit(1);
});
