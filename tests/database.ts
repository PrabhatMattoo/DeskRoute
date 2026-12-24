/** Each worker gets its own copy of one migrated database, so test files run side by side. */
import { Client } from "pg";
import { migrateDatabase } from "@receptionist/core/db/migrate.ts";

const TEMPLATE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://deskroute:deskroute@127.0.0.1:5442/deskroute_test";

const TEMPLATE = new URL(TEMPLATE_URL).pathname.slice(1);

function urlOf(database: string): string {
  const url = new URL(TEMPLATE_URL);
  url.pathname = `/${database}`;
  return url.toString();
}

async function asAdmin(work: (admin: Client) => Promise<void>): Promise<void> {
  const admin = new Client({ connectionString: urlOf("postgres") });
  try {
    await admin.connect();
  } catch (cause) {
    throw new Error("cannot reach the test database, start it with `pnpm db:up`", {
      cause,
    });
  }
  try {
    await work(admin);
  } finally {
    await admin.end();
  }
}

/** Made again on every run, since a migration can be rewritten before it is committed. */
export async function setup(): Promise<void> {
  await asAdmin(async (admin) => {
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE datname = $1 OR datname ~ ('^' || $1 || '_\\d+$')",
      [TEMPLATE],
    );
    for (const { datname } of rows) {
      await admin.query(`DROP DATABASE "${datname}" WITH (FORCE)`);
    }
    await admin.query(`CREATE DATABASE "${TEMPLATE}"`);
  });
  await migrateDatabase(TEMPLATE_URL);
}

export async function copyForThisWorker(): Promise<string> {
  const copy = `${TEMPLATE}_${process.env.VITEST_POOL_ID}`;
  await asAdmin(async (admin) => {
    const { rowCount } = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [copy],
    );
    if (!rowCount) await admin.query(`CREATE DATABASE "${copy}" TEMPLATE "${TEMPLATE}"`);
  });
  return urlOf(copy);
}
