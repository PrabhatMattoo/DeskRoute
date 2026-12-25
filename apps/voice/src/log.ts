import { pino } from "pino";
import { env } from "./env.ts";

/** Names what is logged, since a model's provider hangs its answer on the error, and that can repeat the caller. */
function describeError(err: unknown): object {
  if (!(err instanceof Error)) return { message: String(err) };
  const { name, message, stack } = err;
  return {
    type: name,
    message,
    stack,
    ...("statusCode" in err && { statusCode: err.statusCode }),
  };
}

/** One JSON line for each event. Its own, because LiveKit's logger writes what callers say at every level. */
export const log = pino({ level: env.LOG_LEVEL, serializers: { err: describeError } });
