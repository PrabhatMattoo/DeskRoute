import { env } from "./env.ts";
import { deleteRecording, storageConfigured } from "./providers/storage.ts";
import {
  closeLostCalls,
  deleteCalls,
  listCallsStartedBefore,
} from "./repositories/calls.ts";

const HOUR_MS = 60 * 60 * 1000;

/** As long as a call's pass lasts, after which nothing can save it any more. */
const LOST_AFTER_MS = 12 * HOUR_MS;

const BATCH = 100;

const ago = (ms: number) => new Date(Date.now() - ms);

/** The audio goes first, since the row is the only thing that says where it is. */
export async function cleanUp(): Promise<void> {
  await closeLostCalls(ago(LOST_AFTER_MS));

  const oldest = ago(env.KEEP_CALLS_DAYS * 24 * HOUR_MS);
  for (;;) {
    const calls = await listCallsStartedBefore(oldest, BATCH);
    if (calls.length === 0) return;
    for (const { recordingKey } of calls) {
      if (recordingKey && storageConfigured) await deleteRecording(recordingKey);
    }
    await deleteCalls(calls.map(({ id }) => id));
  }
}
