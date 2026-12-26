/** Reads `process.env` only. In development Node loads the `.env` file in the project root into it. */
import { z } from "zod";

const envSchema = z.object({
  API_URL: z.url(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  AGENT_API_KEY: z.string().min(32),
});

/** Blank counts as unset, so `FOO=` falls through to `.default()`. */
const present = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ""),
);

const parsed = envSchema.safeParse(present);
if (!parsed.success) {
  throw new Error(`invalid environment variables\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
