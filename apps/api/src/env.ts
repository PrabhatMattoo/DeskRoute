/** Reads `process.env` only. In development Node loads the `.env` file in the project root into it. */
import { z } from "zod";

/** Any storage that speaks S3. */
export const STORAGE = [
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
] as const;

const GOOGLE = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
    DATABASE_URL: z.string().min(1),
    /** Signs sessions, and encrypts Google's tokens and the AI providers' keys. */
    BETTER_AUTH_SECRET: z.string().min(32),
    /** The address the dashboard opens at. Google sends the owner back to it. */
    BETTER_AUTH_URL: z.url(),
    /** The agent holds the same one. It opens calls and nothing else. */
    AGENT_API_KEY: z.string().min(32),
    LIVEKIT_URL: z.string().min(1),
    LIVEKIT_API_KEY: z.string().min(1),
    LIVEKIT_API_SECRET: z.string().min(1),
    /** Where phone providers send calls. LiveKit gives no way to look it up. */
    LIVEKIT_SIP_URI: z
      .string()
      .regex(/^sip:[^;\s]+$/, "Write it as sip:<project>.sip.livekit.cloud")
      .optional(),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /** Calls older than this are deleted, with their transcripts and recordings. */
    KEEP_CALLS_DAYS: z.coerce.number().int().positive().default(90),
  })
  .superRefine((cfg, ctx) => {
    // A partial set reads as configured and then fails on every use.
    for (const group of [STORAGE, GOOGLE]) {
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
