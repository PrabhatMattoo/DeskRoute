/** Each run has databases of its own: one that is migrated, and a copy of it for each worker, so files run side by side. */
import { Client } from "pg";
import { inject } from "vitest";
import type { TestProject } from "vitest/node";
import { migrateDatabase } from "../../db/migrate.ts";

declare module "vitest" {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

const SERVER_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://deskroute:deskroute@127.0.0.1:5442/deskroute_test";

const PREFIX = `${nameIn(SERVER_URL)}_run`;

function nameIn(url: string): string {
  return new URL(url).pathname.slice(1);
}

function urlOf(database: string): string {
  const url = new URL(SERVER_URL);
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

/** The process that made a database is in its name, so a run never drops those of another still going. */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err instanceof Error && "code" in err && err.code === "EPERM";
  }
}

async function dropDatabases(isDone: (pid: number) => boolean): Promise<void> {
  await asAdmin(async (admin) => {
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
      [PREFIX],
    );
    for (const { datname } of rows) {
      if (!isDone(Number.parseInt(datname.slice(PREFIX.length)))) continue;
      await admin.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
    }
  });
}

export async function setup(project: TestProject): Promise<void> {
  await dropDatabases((pid) => !isRunning(pid));
  const template = PREFIX + process.pid;
  await asAdmin(async (admin) => {
    await admin.query(`CREATE DATABASE "${template}"`);
  });
  await migrateDatabase(urlOf(template));
  project.provide("testDatabaseUrl", urlOf(template));
}

export async function teardown(): Promise<void> {
  await dropDatabases((pid) => pid === process.pid);
}

export async function copyForThisWorker(): Promise<string> {
  const template = nameIn(inject("testDatabaseUrl"));
  const copy = `${template}_${process.env.VITEST_POOL_ID}`;
  await asAdmin(async (admin) => {
    const { rowCount } = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [copy],
    );
    if (!rowCount) await admin.query(`CREATE DATABASE "${copy}" TEMPLATE "${template}"`);
  });
  return urlOf(copy);
}
