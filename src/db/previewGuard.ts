// Guard for the preview build (scripts/preview-db.ts): a preview may only
// migrate and seed a database that is NOT production. Previews share one Neon
// branch called "preview" (PREVIEW_DATABASE_URL_UNPOOLED); if that ever pointed
// at production, the seed (which only checks VERCEL_ENV) would not stop it.
//
// PRODUCTION_DB_HOST is production's database host name only (no user, no
// password), e.g. ep-xxxx.c-5.ap-southeast-1.aws.neon.tech. It is not a secret.

import { directDatabaseUrl } from "./connect";

type Env = Record<string, string | undefined>;

/** Throws unless the preview's database is clearly not production. Fails closed if the check cannot be made. */
export function assertPreviewDatabaseIsNotProduction(env: Env): void {
  const production = env.PRODUCTION_DB_HOST?.trim().toLowerCase();
  if (!production) {
    throw new Error("Refusing to migrate or seed: set PRODUCTION_DB_HOST (production's database host name, no password) for Preview builds.");
  }
  const host = new URL(directDatabaseUrl({ ...env, VERCEL_ENV: "preview" })).hostname.toLowerCase();
  // Neon's pooled host for the same endpoint is the direct one with "-pooler"; treat them as the same database.
  const same = (a: string, b: string) => a.replace("-pooler.", ".") === b.replace("-pooler.", ".");
  if (same(host, production)) {
    throw new Error("Refusing to migrate or seed: this preview points at the production database. Point PREVIEW_DATABASE_URL_UNPOOLED at the 'preview' branch.");
  }
}
