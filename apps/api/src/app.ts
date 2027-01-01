import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import { ApiError } from "./api-error.ts";
import { env } from "./env.ts";
import { dashboard } from "./dashboard.ts";
import { requestLog } from "./middleware/request-log.ts";
import { answerError } from "./problem.ts";
import { routes } from "./routes.ts";
import { securityHeaders } from "./security-headers.ts";

/** Far above what setting up a business sends, and small enough to hold in memory. */
const MAX_BODY_BYTES = 512 * 1024;

/** Binds no port, so a test can drive it through `app.request()`. */
function createApp() {
  return new Hono()
    .use(securityHeaders)
    .use("/api/*", requestId(), requestLog)
    .use("/api/*", csrf({ origin: new URL(env.PUBLIC_URL).origin }))
    .use(
      "/api/*",
      bodyLimit({
        maxSize: MAX_BODY_BYTES,
        onError: () => {
          throw new ApiError(413, "That's too much to save at once.");
        },
      }),
    )
    .route("/api", routes)
    .all("/api/*", () => {
      throw new ApiError(404, "There's nothing at that address.");
    })
    .route("/", dashboard)
    .onError(answerError);
}

export const app = createApp();
