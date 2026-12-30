/** Reads `process.env` only. In development Node loads the two `.env` files in the project root into it. */
import { z } from "zod";

/** Blank counts as unset, so `FOO=` falls through to `.optional()`. */
export function readEnv<T>(schema: z.ZodType<T>): T {
  const present = Object.fromEntries(
    Object.entries(process.env).filter(([, value]) => value !== ""),
  );
  const parsed = schema.safeParse(present);
  if (!parsed.success) {
    throw new Error(`invalid environment variables\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
