/** What a browser may do on our pages. A script that gets into one can load nothing and send nothing elsewhere. */
import { secureHeaders } from "hono/secure-headers";
import { env } from "./env.ts";
import { isOnLiveKitCloud } from "./providers/livekit.ts";

const { host, protocol } = new URL(env.LIVEKIT_BROWSER_URL ?? env.LIVEKIT_URL);
const isEncrypted = protocol === "https:" || protocol === "wss:";

/** LiveKit Cloud sends a browser on to the server nearest to it, which has a name of its own. */
const liveKitHost = isOnLiveKitCloud ? "*.livekit.cloud" : host;

export const securityHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    connectSrc: [
      "'self'",
      `${isEncrypted ? "https" : "http"}://${liveKitHost}`,
      `${isEncrypted ? "wss" : "ws"}://${liveKitHost}`,
    ],
    // Recordings play from the owner's storage, and samples of a voice from its provider.
    mediaSrc: ["'self'", "https:"],
    imgSrc: ["'self'", "data:"],
    // Menus and toasts place themselves with inline styles.
    styleSrc: ["'self'", "'unsafe-inline'"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  permissionsPolicy: { microphone: ["self"], camera: [], geolocation: [] },
  // The default speaks for every subdomain too, and those belong to whoever owns the domain.
  strictTransportSecurity: "max-age=31536000",
});
