import { pino } from "pino";
import { env } from "./env.ts";

/** One JSON line for each event. Its own, because LiveKit's logger writes what callers say at every level. */
export const log = pino({ level: env.LOG_LEVEL });
