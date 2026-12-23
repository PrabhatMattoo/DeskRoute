import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { routes } from "./routes.js";

export type AppOptions = {
  /**
   * Origins permitted to call the API. Anything else gets no
   * `access-control-allow-origin` header at all, so the browser blocks it.
   */
  allowedOrigins: string[];
};

/** Far above what setting up a business sends, and small enough to hold in memory. */
const MAX_BODY_BYTES = 512 * 1024;

const LOCALHOST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Exact match, except that any localhost port passes once a localhost origin is
 * listed: Vite takes the next free port when its default is busy.
 */
export function isAllowedOrigin(origin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes(origin)) return true;
  if (!allowedOrigins.some((o) => LOCALHOST.test(o))) return false;
  return LOCALHOST.test(origin);
}

/**
 * Builds the API app without binding a port, so tests can drive it through
 * `app.request()`.
 */
export function createApp({ allowedOrigins }: AppOptions) {
  const app = new Hono();

  // Scoped to the dashboard. `cors()` with no options answers every origin with
  // `*` on every route, /api/admin/* included.
  app.use(
    "*",
    cors({
      origin: (origin) => (isAllowedOrigin(origin, allowedOrigins) ? origin : null),
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      maxAge: 86_400,
    }),
  );

  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ message: "That is too much to save at once." }, 413),
    }),
  );

  app.route("/api", routes);

  app.onError((err, c) => {
    // Hono raises these on purpose, such as a 400 for a body that is not JSON.
    if (err instanceof HTTPException) return err.getResponse();
    console.error("[server] unhandled error:", err);
    return c.json(
      { message: "That didn't work because of an internal error. Try again." },
      500,
    );
  });

  return app;
}
