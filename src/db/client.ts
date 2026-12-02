import "server-only";

import type { Pool } from "@neondatabase/serverless";
import { createAppPool, describeError, directDatabaseUrl, drizzleFor, type Db } from "./connect";

// One pool per server instance, created on first use so builds without a
// database (CI) never try to connect.
let pool: Pool | null = null;
let db: Db | null = null;

export function getDb(): Db {
  if (!db) {
    pool = createAppPool(directDatabaseUrl());
    pool.on("error", (err: unknown) => console.error("[db] idle client error:", describeError(err)));
    db = drizzleFor(pool);
  }
  return db;
}
