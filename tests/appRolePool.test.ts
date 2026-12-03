// AppRolePool: every connection runs `SET ROLE sprn_app` before any app query,
// on every path the app uses (pool.connect() promise and callback forms,
// pool.query(), Drizzle transactions), and a failed SET ROLE destroys the
// connection instead of handing it out. The driver's own connect() is replaced
// by a fake client that records what it is asked to run.

import { EventEmitter } from "node:events";
import { Pool } from "@neondatabase/serverless";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_POOL_IDLE_MS, APP_POOL_MAX, AppRolePool, createAppPool, describeError, directDatabaseUrl, drizzleFor } from "@/db/connect";
import { units } from "@/db/schema";

class FakeClient extends EventEmitter {
  queries: string[] = [];
  released: unknown[] = [];
  constructor(private failSetRole = false) {
    super();
  }
  query(text: string | { text: string }, values?: unknown, cb?: (err?: Error, res?: unknown) => void) {
    const sqlText = typeof text === "string" ? text : text.text;
    const callback = typeof values === "function" ? (values as typeof cb) : cb;
    this.queries.push(sqlText);
    const fail = this.failSetRole && sqlText.startsWith("SET ROLE");
    const result = { rows: [], fields: [], rowCount: 0, command: "SELECT" };
    if (callback) {
      queueMicrotask(() => (fail ? callback(new Error("role does not exist")) : callback(undefined, result)));
      return;
    }
    return fail ? Promise.reject(new Error("role does not exist")) : Promise.resolve(result);
  }
  release = (err?: unknown) => {
    this.released.push(err);
  };
}

const parent = Object.getPrototypeOf(AppRolePool.prototype) as Pool;
const realConnect = parent.connect;
let handedOut: FakeClient[];
let nextFails: boolean;

beforeEach(() => {
  handedOut = [];
  nextFails = false;
  // The driver's pool, minus the network: each connect() hands out a fresh fake client.
  (parent as unknown as { connect: () => Promise<FakeClient> }).connect = function () {
    const c = new FakeClient(nextFails);
    handedOut.push(c);
    return Promise.resolve(c);
  };
});

afterEach(() => {
  (parent as unknown as { connect: typeof realConnect }).connect = realConnect;
});

const newPool = () => new AppRolePool({ connectionString: "postgresql://u:p@ep-x.example/db" });

describe("AppRolePool", () => {
  it("runs SET ROLE sprn_app first, on connect() (promise form)", async () => {
    const client = await newPool().connect();
    await client.query("SELECT 1");
    expect(handedOut[0].queries).toEqual(["SET ROLE sprn_app", "SELECT 1"]);
  });

  it("runs SET ROLE sprn_app first, on connect() (callback form)", async () => {
    const pool = newPool();
    await new Promise<void>((resolve, reject) =>
      pool.connect((err, client, done) => {
        if (err || !client) return reject(err);
        expect(handedOut[0].queries).toEqual(["SET ROLE sprn_app"]);
        done();
        expect(handedOut[0].released).toEqual([undefined]);
        resolve();
      }),
    );
  });

  it("runs SET ROLE sprn_app first, on pool.query() (what Drizzle uses outside transactions)", async () => {
    await newPool().query("SELECT 2");
    expect(handedOut[0].queries).toEqual(["SET ROLE sprn_app", "SELECT 2"]);
  });

  it("runs SET ROLE sprn_app first, for a Drizzle query and a Drizzle transaction", async () => {
    const db = drizzleFor(newPool());
    await db.select().from(units);
    await db.transaction(async (tx) => {
      await tx.select().from(units);
    });
    expect(handedOut).toHaveLength(2);
    for (const c of handedOut) expect(c.queries[0]).toBe("SET ROLE sprn_app");
    expect(handedOut[1].queries[1].trim()).toBe("begin");
  });

  it("does not repeat SET ROLE when the pool hands back a connection it already set", async () => {
    const pool = newPool();
    const reused = new FakeClient();
    (parent as unknown as { connect: () => Promise<FakeClient> }).connect = () => Promise.resolve(reused);
    await (await pool.connect()).query("SELECT 1");
    await (await pool.connect()).query("SELECT 2");
    expect(reused.queries).toEqual(["SET ROLE sprn_app", "SELECT 1", "SELECT 2"]);
  });

  it("destroys the connection and fails when SET ROLE fails (promise form)", async () => {
    nextFails = true;
    await expect(newPool().connect()).rejects.toThrow(/role does not exist/);
    expect(handedOut[0].queries).toEqual(["SET ROLE sprn_app"]);
    expect(handedOut[0].released).toHaveLength(1);
    expect(handedOut[0].released[0]).toBeInstanceOf(Error); // release(err) = destroy, never back to the pool
  });

  it("never runs the app query when SET ROLE fails (pool.query and Drizzle)", async () => {
    nextFails = true;
    await expect(newPool().query("SELECT secret")).rejects.toThrow(/role does not exist/);
    nextFails = true;
    await expect(drizzleFor(newPool()).select().from(units)).rejects.toThrow();
    for (const c of handedOut) expect(c.queries).toEqual(["SET ROLE sprn_app"]);
  });

  it("passes the error to the callback when SET ROLE fails", async () => {
    nextFails = true;
    const pool = newPool();
    const err = await new Promise<Error | undefined>((resolve) => pool.connect((e) => resolve(e)));
    expect(err?.message).toMatch(/role does not exist/);
  });

  it("is small: a few connections per server instance, idle ones closed quickly", () => {
    const pool = createAppPool("postgresql://u:p@ep-x.example/db");
    expect(pool).toBeInstanceOf(AppRolePool);
    expect(pool.options.max).toBe(APP_POOL_MAX);
    expect(pool.options.idleTimeoutMillis).toBe(APP_POOL_IDLE_MS);
    expect(APP_POOL_MAX).toBeLessThanOrEqual(3);
  });
});

describe("secrets stay out of errors and logs", () => {
  it("a malformed connection string error does not contain the string", () => {
    const secret = "postgresql://u:s3cretpw@@bad host/db";
    let thrown: unknown;
    try {
      directDatabaseUrl({ DATABASE_URL_UNPOOLED: secret });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(JSON.stringify(thrown)).not.toContain("s3cretpw");
    expect(describeError(thrown)).not.toContain("s3cretpw");
    expect(Object.keys(thrown as object)).toEqual([]);
  });
  it("an error summary never includes the SQL or its parameters, only codes and messages", () => {
    const pgErr = Object.assign(new Error('new row for relation "referrals" violates check constraint "referrals_notes_length"'), {
      code: "23514",
      constraint: "referrals_notes_length",
      detail: "Failing row contains (… private note …)",
    });
    const wrapped = Object.assign(new Error('Failed query: insert into "referrals" … \nparams: Private note text'), { cause: pgErr });
    const out = describeError(wrapped);
    expect(out).toMatch(/code=23514 constraint=referrals_notes_length/);
    expect(out).not.toMatch(/Private note|private note|params|insert into/);
  });
});
