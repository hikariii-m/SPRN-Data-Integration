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
 * Which variable holds the database for this deployment. A Vercel preview reads
 * only PREVIEW_DATABASE_URL_UNPOOLED (the shared Neon branch "preview"), never
 * DATABASE_URL_UNPOOLED: the Neon integration sets that one to production for
 * Preview as well, and it cannot be edited.
 */
export function databaseUrlVariable(env: Env = process.env): "PREVIEW_DATABASE_URL_UNPOOLED" | "DATABASE_URL_UNPOOLED" {
  return env.VERCEL_ENV === "preview" ? "PREVIEW_DATABASE_URL_UNPOOLED" : "DATABASE_URL_UNPOOLED";
}

/**
 * The direct (unpooled) connection string. `SET ROLE` is a per-session setting,
 * so it must not go through Neon's transaction-mode pooler (PgBouncer), which
 * can hand the next query to a different server session.
 */
export function directDatabaseUrl(env: Env = process.env): string {
  const name = databaseUrlVariable(env);
  const url = env[name];
  if (!url) throw new Error(`${name} is not set (Neon direct connection string).`);
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    // Never rethrow the URL error: it carries the full string, password included.
    throw new Error(`${name} is not a valid connection string.`);
  }
  if (/-pooler\./.test(hostname)) {
    throw new Error(`${name} points at the Neon pooler; use the direct (unpooled) host.`);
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

/**
 * Error text for logs: error names, Postgres codes, constraint names and
 * messages along the cause chain, and where it was thrown. Never the SQL or
 * its parameters (drizzle puts both in "Failed query: …" messages, and those
 * parameters can hold an officer's free text), nor other driver properties.
 */
export function describeError(err: unknown): string {
  const parts: string[] = [];
  let where = "";
  for (let e: unknown = err, depth = 0; e && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if (!(e instanceof Error) && typeof e !== "object") {
      parts.push(String(e));
      break;
    }
    const x = e as { name?: string; message?: string; code?: unknown; constraint?: unknown; stack?: string };
    const message = typeof x.message === "string" && !x.message.startsWith("Failed query") ? x.message.split("\n")[0].slice(0, 300) : "(query failed)";
    const code = typeof x.code === "string" ? ` code=${x.code}` : "";
    const constraint = typeof x.constraint === "string" ? ` constraint=${x.constraint}` : "";
    parts.push(`${x.name ?? "Error"}: ${message}${code}${constraint}`);
    where ||= x.stack?.split("\n").find((l) => l.trim().startsWith("at "))?.trim() ?? "";
  }
  if (parts.length === 0) parts.push(String(err));
  return `${parts.join(" <- ")}${where ? ` (${where})` : ""}`;
}

/** Owner-role pool for migrations and the seed. Never used by request handlers. */
export function createOwnerPool(url: string): Pool {
  return new Pool({ connectionString: url, max: 1 });
}

export function drizzleFor(pool: Pool): Db {
  return drizzle(pool, { schema }) as unknown as Db;
}
