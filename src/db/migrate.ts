import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { drizzle } from "drizzle-orm/neon-serverless";
import { createOwnerPool } from "./connect";

/** Applies the generated migrations in ./drizzle as the owner role. */
export async function runMigrations(url: string): Promise<void> {
  const pool = createOwnerPool(url);
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
}
