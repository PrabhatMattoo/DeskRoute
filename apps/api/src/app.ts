import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { ApiError } from "@receptionist/core/api-error.js";
import { env } from "@receptionist/core/env.js";
import { dashboard } from "./dashboard.js";
import { answerError } from "./problem.js";
import { routes } from "./routes.js";

/** Far above what setting up a business sends, and small enough to hold in memory. */
const MAX_BODY_BYTES = 512 * 1024;

/** Binds no port, so a test can drive it through `app.request()`. */
export function createApp() {
  return new Hono()
    .use("/api/*", csrf({ origin: new URL(env.BETTER_AUTH_URL).origin }))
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
