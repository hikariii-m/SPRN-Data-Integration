// Guard for the preview build (scripts/preview-db.ts): a preview may only
// migrate and seed a database that is NOT production. Previews share one Neon
// branch called "preview"; if a preview's DATABASE_URL_UNPOOLED ever pointed
// at production, the seed (which only checks VERCEL_ENV) would not stop it.
//
// PRODUCTION_DB_HOST is production's database host name only (no user, no
// password), e.g. ep-xxxx.c-5.ap-southeast-1.aws.neon.tech. It is not a secret.

type Env = Record<string, string | undefined>;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL_UNPOOLED is not a valid connection string.");
  }
};

/** Throws unless the preview's database is clearly not production. Fails closed if the check cannot be made. */
export function assertPreviewDatabaseIsNotProduction(env: Env): void {
  const production = env.PRODUCTION_DB_HOST?.trim().toLowerCase();
  if (!production) {
    throw new Error("Refusing to migrate or seed: set PRODUCTION_DB_HOST (production's database host name, no password) for Preview builds.");
  }
  const url = env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set for this preview.");
  const host = hostOf(url);
  // Neon's pooled host for the same endpoint is the direct one with "-pooler"; treat them as the same database.
  const same = (a: string, b: string) => a.replace("-pooler.", ".") === b.replace("-pooler.", ".");
  if (same(host, production)) {
    throw new Error("Refusing to migrate or seed: this preview points at the production database. Point Preview's DATABASE_URL_UNPOOLED at the 'preview' branch.");
  }
}
