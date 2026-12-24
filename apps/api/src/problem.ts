import { STATUS_CODES } from "node:http";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiError, type FieldError } from "./api-error.ts";
import { log } from "./log.ts";

/** Problem Details, RFC 9457. */
function problem(
  c: Context,
  status: ContentfulStatusCode,
  detail: string,
  errors?: FieldError[],
) {
  return c.json(
    { type: "about:blank", title: STATUS_CODES[status], status, detail, errors },
    status,
    { "Content-Type": "application/problem+json" },
  );
}

/** The one place a failure becomes a response. */
export function answerError(err: Error, c: Context) {
  if (err instanceof ApiError) return problem(c, err.status, err.message, err.errors);
  // Hono raises these on purpose, such as a 400 for a body that is not JSON.
  // Each has a status that carries a body, which its type leaves open.
  if (err instanceof HTTPException) {
    return problem(
      c,
      err.status as ContentfulStatusCode,
      "That request couldn't be read.",
    );
  }
  log.error({ err, requestId: c.get("requestId") }, "Could not answer a request");
  return problem(c, 500, "That didn't work because of an internal error. Try again.");
}
