import { DrizzleQueryError } from "drizzle-orm";
import { pino } from "pino";
import { env } from "./env.ts";

/** Names what is logged, since a library hangs the request on its error, with the caller's name and number in it. */
export function describeError(err: unknown): object {
  if (!(err instanceof Error)) return { message: String(err) };
  // Its own message repeats the values of the query, and the cause says what went wrong.
  if (err instanceof DrizzleQueryError) {
    return { ...describeError(err.cause), query: err.query };
  }
  const { name, message, stack } = err;
  return {
    type: name,
    message,
    stack,
    ...("code" in err && { code: err.code }),
    ...("status" in err && { status: err.status }),
  };
}

/** One JSON line for each event, on standard output. */
export const log = pino({
  level: env.LOG_LEVEL,
  serializers: { err: describeError },
  redact: ["token", "password", "authorization", "cookie", "*.token", "*.password"],
});
