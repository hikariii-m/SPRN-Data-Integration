// Database connections over the Neon serverless driver in Pool mode (WebSockets,
// session semantics), shared by the app server and the owner scripts.
// Not imported by browser code; src/db/client.ts is the server-only entry.

import { Pool, type PoolClient } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import { APP_ROLE } from "./schema";

type Env = Record<string, string | undefined>;

/** Any Drizzle Postgres database with our schema: Neon in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * The direct (unpooled) connection string. `SET ROLE` is a per-session setting,
 * so it must not go through Neon's transaction-mode pooler (PgBouncer), which
 * can hand the next query to a different server session.
 */
export function directDatabaseUrl(env: Env = process.env): string {
  const url = env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set (Neon direct connection string).");
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    // Never rethrow the URL error: it carries the full string, password included.
    throw new Error("DATABASE_URL_UNPOOLED is not a valid connection string.");
  }
  if (/-pooler\./.test(hostname)) {
    throw new Error("DATABASE_URL_UNPOOLED points at the Neon pooler; use the direct (unpooled) host.");
  }
  return url;
}

const ROLE_SET = Symbol("sprnAppRoleSet");
type TaggedClient = PoolClient & { [ROLE_SET]?: true };
type ConnectCallback = (err: Error | undefined, client: PoolClient | undefined, done: (release?: unknown) => void) => void;

/**
 * A pool that runs `SET ROLE sprn_app` on each new connection before handing it
 * out, so app queries carry only the app role's grants. If SET ROLE fails, the
 * connection is destroyed and the caller gets the error: nothing ever runs as
 * the owner role by mistake. `pool.query()` (used by Drizzle) goes through
 * `connect()`, so it is covered too.
 */
export class AppRolePool extends Pool {
  connect(): Promise<PoolClient>;
  connect(callback: ConnectCallback): void;
  connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const ready = (super.connect() as Promise<PoolClient>).then(async (client) => {
      const tagged = client as TaggedClient;
      if (!tagged[ROLE_SET]) {
        try {
          await client.query(`SET ROLE ${APP_ROLE}`);
          tagged[ROLE_SET] = true;
        } catch (err) {
          client.release(err instanceof Error ? err : true); // destroy, never reuse
          throw err;
        }
      }
      return client;
    });
    if (!callback) return ready;
    ready.then(
      (client) => callback(undefined, client, (release) => client.release(release as Error | boolean | undefined)),
      (err: unknown) => callback(err instanceof Error ? err : new Error(String(err)), undefined, () => {}),
    );
  }
}

/**
 * Direct (unpooled) connections count against Neon's connection limit, and each
 * Vercel instance has its own pool, so keep it small and close idle ones fast.
 */
export const APP_POOL_MAX = 3;
export const APP_POOL_IDLE_MS = 10_000;

export function createAppPool(url: string): Pool {
  return new AppRolePool({ connectionString: url, max: APP_POOL_MAX, idleTimeoutMillis: APP_POOL_IDLE_MS });
}

/** Error text for logs: message and stack only, never extra properties a driver may attach. */
export function describeError(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}

/** Owner-role pool for migrations and the seed. Never used by request handlers. */
export function createOwnerPool(url: string): Pool {
  return new Pool({ connectionString: url, max: 1 });
}

export function drizzleFor(pool: Pool): Db {
  return drizzle(pool, { schema }) as unknown as Db;
}
