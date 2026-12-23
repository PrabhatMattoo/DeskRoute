/** Reads `process.env` only. Each app's dev script loads its `.env` file into it. */
import { z } from "zod";

const RECORDING = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
] as const;

const GOOGLE = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;

const coreEnvSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    LIVEKIT_URL: z.string().min(1),
    LIVEKIT_API_KEY: z.string().min(1),
    LIVEKIT_API_SECRET: z.string().min(1),
    /** Signs sessions and encrypts Google's tokens, so the API and the worker share one. */
    BETTER_AUTH_SECRET: z.string().min(32),
    /** The address the dashboard opens at. Google sends the owner back to it. */
    BETTER_AUTH_URL: z.string().url(),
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
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Set all of ${group.join(", ")}, or none of them`,
        });
      }
    }
  });

/** Blank counts as unset, so `FOO=` falls through to `.optional()`. Throws
 *  rather than exiting, so importing this never kills the test runner. */
export function parseEnv<T extends z.ZodTypeAny>(schema: T, source: unknown): z.infer<T> {
  const present = Object.fromEntries(
    Object.entries(source as Record<string, unknown>).filter(([, v]) => v !== ""),
  );
  const parsed = schema.safeParse(present);
  if (parsed.success) return parsed.data;

  const detail = parsed.error.issues
    .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment variables:\n${detail}`);
}

export const env = parseEnv(coreEnvSchema, process.env);
