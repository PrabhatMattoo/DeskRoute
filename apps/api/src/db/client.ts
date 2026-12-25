import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env.ts";
import { log } from "../log.ts";

/** Without TCP probes the network drops idle sockets, and `pg` hands out a dead client. */
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  maxUses: 7_500,
});

pool.on("error", (err) => {
  log.warn({ err }, "Lost an idle database connection");
});

export const db = drizzle(pool);

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Throws when the database cannot be reached. */
export async function pingDatabase(): Promise<void> {
  await db.execute(sql`SELECT 1`);
}

/** Pooled sockets are libuv handles, so without this the process ignores SIGINT. */
export async function closeDb(): Promise<void> {
  await pool.end();
}
