/** Proves that the first person to sign up is the one who runs the server, since a new install is open to whoever finds it. */
import { timingSafeEqual } from "hono/utils/buffer";
import { deriveKey } from "./derive-key.ts";
import { env } from "./env.ts";

const token = deriveKey("deskroute setup link").toString("base64url");

/** Behind a `#`, which a browser keeps to itself, so the token ends up in no server's log on the way. */
export const setupLink = new URL(`/sign-in#setup=${token}`, env.PUBLIC_URL).href;

export const isSetupToken = (given: string | null | undefined) =>
  timingSafeEqual(given ?? "", token);
