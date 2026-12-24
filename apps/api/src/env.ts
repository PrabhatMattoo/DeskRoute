/** Reads `process.env` only. In development Node loads the `.env` file beside this app into it. */
import { z } from "zod";

const RECORDING = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
] as const;

const GOOGLE = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
    DATABASE_URL: z.string().min(1),
    /** Signs sessions and encrypts Google's tokens. */
    BETTER_AUTH_SECRET: z.string().min(32),
    /** The address the dashboard opens at. Google sends the owner back to it. */
    BETTER_AUTH_URL: z.url(),
    /** The agent holds the same one. It opens calls and nothing else. */
    AGENT_API_KEY: z.string().min(32),
    LIVEKIT_URL: z.string().min(1),
    LIVEKIT_API_KEY: z.string().min(1),
    LIVEKIT_API_SECRET: z.string().min(1),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    R2_ACCOUNT_ID: z.string().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    R2_BUCKET_NAME: z.string().min(1).optional(),
  })
  .superRefine((cfg, ctx) => {
    // A partial set reads as configured and then fails on every use.
    for (const group of [RECORDING, GOOGLE]) {
      const missing = group.filter((key) => !cfg[key]);
      if (missing.length === group.length) continue;
      for (const key of missing) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Set all of ${group.join(", ")}, or none of them`,
        });
      }
    }
  });

/** Blank counts as unset, so `FOO=` falls through to `.optional()`. */
const present = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ""),
);

const parsed = envSchema.safeParse(present);
if (!parsed.success) {
  throw new Error(`invalid environment variables\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
