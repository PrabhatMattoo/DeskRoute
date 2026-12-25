import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { listEscalations } from "../../repositories/escalations.ts";
import { resolveEscalation } from "../../repositories/knowledge.ts";
import { escalationResolveSchema, escalationsQuerySchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body, idParam, query } from "../../validate.ts";

export const escalations = new Hono<BusinessEnv>()
  .get("/", query(escalationsQuerySchema), async (c) => {
    const { status } = c.req.valid("query");
    return c.json(await listEscalations(c.get("business").id, status));
  })
  .post("/:id/resolve", idParam, body(escalationResolveSchema), async (c) => {
    const id = c.req.valid("param").id;
    const { answer } = c.req.valid("json");
    if (!(await resolveEscalation(c.get("business").id, id, answer))) {
      throw new ApiError(404, "That question isn't here any more.");
    }
    return c.json({ id, status: "resolved" });
  });
