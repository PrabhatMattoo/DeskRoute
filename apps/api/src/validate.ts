import { zValidator } from "@hono/zod-validator";
import { z, type ZodType } from "zod";
import type { $ZodIssue } from "zod/v4/core";
import { ApiError, type FieldLocation } from "./api-error.ts";

function refuse(issues: $ZodIssue[], locate: (path: string) => FieldLocation): never {
  const errors = issues.map((issue) => ({
    detail: issue.message,
    ...locate(issue.path.join("/")),
  }));
  throw new ApiError(400, errors[0]!.detail, errors);
}

export const body = <T extends ZodType>(schema: T) =>
  zValidator("json", schema, (result) => {
    if (!result.success)
      refuse(result.error.issues, (path) => ({ pointer: `#/${path}` }));
  });

/** The `:id` of a route. Anything but an id names nothing, and Postgres would refuse it with an error. */
export const idParam = zValidator("param", z.object({ id: z.uuid() }), (result) => {
  if (!result.success) throw new ApiError(404, "There's nothing at that address.");
});

export const query = <T extends ZodType>(schema: T) =>
  zValidator("query", schema, (result) => {
    if (!result.success) refuse(result.error.issues, (path) => ({ parameter: path }));
  });
