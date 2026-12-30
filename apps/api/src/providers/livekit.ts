import { env } from "../env.ts";

/** LiveKit's own cloud also runs AI models and gives out phone numbers. A server of your own does neither. */
export const isOnLiveKitCloud = new URL(env.LIVEKIT_URL).hostname.endsWith(
  ".livekit.cloud",
);
