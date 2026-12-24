import { hkdfSync } from "node:crypto";
import { sign, verify } from "hono/jwt";
import { z } from "zod";
import { env } from "./env.ts";

/** What a request during a call may act on. The agent cannot change it, since only the API signs one. */
const callPassSchema = z.object({
  businessId: z.uuid(),
  /** Null in a browser test, which writes no call. */
  callId: z.uuid().nullable(),
  callerId: z.uuid().nullable(),
  callerPhone: z.string().nullable(),
});

export type CallPass = z.infer<typeof callPassSchema>;

/** Longer than any call, and short enough that an old pass is worth nothing. */
const LASTS_SECONDS = 12 * 60 * 60;

/** Its own key, so a pass and a sign-in cookie can never stand in for each other. */
const key = Buffer.from(
  hkdfSync("sha256", env.BETTER_AUTH_SECRET, "", "deskroute call pass", 32),
).toString("base64");

export function signCallPass(pass: CallPass): Promise<string> {
  return sign({ ...pass, exp: Math.floor(Date.now() / 1000) + LASTS_SECONDS }, key);
}

/** Null for a pass that is missing, altered or out of date. */
export async function readCallPass(token: string): Promise<CallPass | null> {
  try {
    return callPassSchema.parse(await verify(token, key, "HS256"));
  } catch {
    return null;
  }
}
