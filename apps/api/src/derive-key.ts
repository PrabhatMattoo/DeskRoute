import { hkdfSync } from "node:crypto";
import { env } from "./env.ts";

/** A key for one purpose, so nothing signed or made for another can ever stand in for it. */
export const deriveKey = (purpose: string): Buffer =>
  Buffer.from(hkdfSync("sha256", env.BETTER_AUTH_SECRET, "", purpose, 32));
