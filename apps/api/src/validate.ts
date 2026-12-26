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

/** Part of the path. A value that can't exist names nothing, and Postgres would refuse it with an error. */
export const param = <T extends ZodType>(schema: T) =>
  zValidator("param", schema, (result) => {
    if (!result.success) throw new ApiError(404, "There's nothing at that address.");
  });

/** The `:id` of a route. */
export const idParam = param(z.object({ id: z.uuid() }));

export const query = <T extends ZodType>(schema: T) =>
  zValidator("query", schema, (result) => {
    if (!result.success) refuse(result.error.issues, (path) => ({ parameter: path }));
  });
