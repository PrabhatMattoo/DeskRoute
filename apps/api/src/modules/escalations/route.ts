import { Hono } from "hono";
import { ApiError } from "@receptionist/core/api-error.js";
import type { AppEnv } from "../../types.js";
import {
  listEscalations,
  getEscalationById,
} from "@receptionist/core/repositories/escalations.js";
import { resolveEscalationWithKnowledge } from "@receptionist/core/repositories/knowledge.js";
import { escalationResolveSchema, escalationsQuerySchema } from "../../schemas.js";
import { body, query } from "../../validate.js";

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
