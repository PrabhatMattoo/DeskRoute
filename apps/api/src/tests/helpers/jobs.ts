import { writeAppointment } from "../../calendar-sync.ts";
import { boss, WRITE_APPOINTMENT, type AppointmentJob } from "../../queue.ts";

const MANY = 50;

/** Runs the jobs waiting now, each once, and answers with how many worked. A failed one waits for its next try. */
export async function runJobs(): Promise<number> {
  const jobs = await boss.fetch<AppointmentJob>(WRITE_APPOINTMENT, {
    batchSize: MANY,
    ignoreStartAfter: true,
  });
  let worked = 0;
  for (const { id, data } of jobs) {
    try {
      await writeAppointment(data);
      await boss.complete(WRITE_APPOINTMENT, id);
      worked++;
    } catch (err) {
      await boss.fail(WRITE_APPOINTMENT, id, { message: String(err) });
    }
  }
  return worked;
}
