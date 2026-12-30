/** Work that has to happen even if this process stops: each job is saved in the transaction of the change that needs it. */
import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { Transaction } from "./db/client.ts";
import { env } from "./env.ts";
import { log } from "./log.ts";

export const WRITE_APPOINTMENT = "write-appointment";
export const SYNC_CALENDARS = "sync-calendars";
export const CLEAN_UP = "clean-up";
export const CONNECT_PHONE_LINE = "connect-phone-line";

/** A Google calendar, and the linked account that holds it. */
export type CalendarChoice = { accountId: string; calendarId: string };

export type AppointmentJob = {
  businessId: string;
  appointmentId: string;
  /** The calendar the event leaves, once the owner has chosen another. */
  leaving?: CalendarChoice;
};

export type PhoneLineJob = { businessId: string };

const HOUR_SECONDS = 60 * 60;

export const boss = new PgBoss({ connectionString: env.DATABASE_URL, max: 2 });

boss.on("error", (err) => log.warn({ err }, "Lost the job queue for a moment"));

/** Creates its own tables on first use. A queue has to exist before a job can be sent to it. */
export async function startQueue(): Promise<void> {
  await boss.start();
  await boss.createQueue(WRITE_APPOINTMENT, {
    // One at a time for each appointment, so an older state never lands on a newer one.
    policy: "singleton",
    // About a day, which outlasts an outage at Google.
    retryLimit: 30,
    retryDelay: 15,
    retryBackoff: true,
    retryDelayMax: HOUR_SECONDS,
  });
  // The next minute asks again, so a failed look is not repeated and its record is not kept.
  await boss.createQueue(SYNC_CALENDARS, {
    policy: "exclusive",
    retryLimit: 0,
    deleteAfterSeconds: HOUR_SECONDS,
  });
  await boss.createQueue(CLEAN_UP);
  // LiveKit may start after the API, or be away for a while.
  await boss.createQueue(CONNECT_PHONE_LINE, {
    policy: "singleton",
    retryLimit: 30,
    retryDelay: 5,
    retryBackoff: true,
    retryDelayMax: HOUR_SECONDS,
  });
}

export async function queueAppointmentWrite(
  tx: Transaction,
  job: AppointmentJob,
): Promise<void> {
  await boss.send(WRITE_APPOINTMENT, job, {
    singletonKey: job.appointmentId,
    db: fromDrizzle(tx, sql),
  });
}
