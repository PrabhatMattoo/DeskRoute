import { zValidator } from "@hono/zod-validator";
import type { ZodError, ZodType } from "zod";
import { ApiError, type FieldLocation } from "@receptionist/core/api-error.js";

function refuse(error: ZodError, locate: (path: string) => FieldLocation): never {
  const errors = error.issues.map((issue) => ({
    detail: issue.message,
    ...locate(issue.path.join("/")),
  }));
  throw new ApiError(400, errors[0]!.detail, errors);
}

export const body = <T extends ZodType>(schema: T) =>
  zValidator("json", schema, (result) => {
    if (!result.success) refuse(result.error, (path) => ({ pointer: `#/${path}` }));
  });

export const query = <T extends ZodType>(schema: T) =>
  zValidator("query", schema, (result) => {
    if (!result.success) refuse(result.error, (path) => ({ parameter: path }));
  });
