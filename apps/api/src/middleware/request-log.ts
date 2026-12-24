import { createMiddleware } from "hono/factory";
import { log } from "../log.ts";

/** One line for each request, once its answer is known. */
export const requestLog = createMiddleware(async (c, next) => {
  const started = performance.now();
  await next();
  log.info(
    {
      requestId: c.get("requestId"),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Math.round(performance.now() - started),
    },
    "Answered a request",
  );
});
