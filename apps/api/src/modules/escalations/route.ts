import { Hono } from "hono";
import { ApiError } from "@receptionist/core/api-error.ts";
import type { AppEnv } from "../../types.ts";
import {
  listEscalations,
  getEscalationById,
} from "@receptionist/core/repositories/escalations.ts";
import { resolveEscalationWithKnowledge } from "@receptionist/core/repositories/knowledge.ts";
import { escalationResolveSchema, escalationsQuerySchema } from "../../schemas.ts";
import { body, query } from "../../validate.ts";

export const escalations = new Hono<AppEnv>()
  .get("/", query(escalationsQuerySchema), async (c) => {
    const { status } = c.req.valid("query");
    return c.json(await listEscalations(c.get("agent").id, status));
  })
  .post("/:id/resolve", body(escalationResolveSchema), async (c) => {
    const agentId = c.get("agent").id;
    const id = c.req.param("id");

    const escalation = await getEscalationById(id, agentId);
    if (!escalation) throw new ApiError(404, "That question isn't here any more.");

    await resolveEscalationWithKnowledge(escalation, agentId, c.req.valid("json").answer);
    return c.json({ id, status: "resolved" });
  });
