import type { JobWithMetadata } from "pg-boss";
import { syncCalendars, writeAppointment } from "./calendar-sync.ts";
import { cleanUp } from "./clean-up.ts";
import { log } from "./log.ts";
import { connectSavedLine, queueSavedLines } from "./phone-lines.ts";
import {
  boss,
  CLEAN_UP,
  CONNECT_PHONE_LINE,
  startQueue,
  SYNC_CALENDARS,
  WRITE_APPOINTMENT,
  type AppointmentJob,
  type PhoneLineJob,
} from "./queue.ts";

/** Thrown again once it is logged, so the queue tries again later. */
async function work<Data extends object>(
  name: string,
  handle: (data: Data) => Promise<void>,
): Promise<void> {
  await boss.work(
    name,
    { includeMetadata: true },
    async (jobs: JobWithMetadata<Data>[]) => {
      for (const { data, retryCount, retryLimit } of jobs) {
        try {
          await handle(data);
        } catch (err) {
          if (retryCount < retryLimit)
            log.warn({ err, job: name, data }, "Put off a job");
          else log.error({ err, job: name, data }, "Gave up on a job");
          throw err;
        }
      }
    },
  );
}

export async function startJobs(): Promise<void> {
  await startQueue();
  await work<AppointmentJob>(WRITE_APPOINTMENT, writeAppointment);
  await work(SYNC_CALENDARS, syncCalendars);
  await work(CLEAN_UP, cleanUp);
  await boss.schedule(SYNC_CALENDARS, "* * * * *");
  await boss.schedule(CLEAN_UP, "0 3 * * *");
  await work<PhoneLineJob>(CONNECT_PHONE_LINE, connectSavedLine);
  await queueSavedLines();
}
