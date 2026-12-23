import { Hono } from "hono";
import { ApiError } from "@receptionist/core/api-error.js";
import type { AppEnv } from "../../types.js";
import { listCalls, getCallById } from "@receptionist/core/repositories/calls.js";
import { getPresignedRecordingUrl } from "@receptionist/core/providers/storage.js";
import { callsQuerySchema } from "../../schemas.js";
import { query } from "../../validate.js";

const callNotFound = () => new ApiError(404, "That call isn't here any more.");

export const calls = new Hono<AppEnv>()
  .get("/", query(callsQuerySchema), async (c) => {
    const { limit, offset } = c.req.valid("query");
    return c.json(await listCalls(c.get("agent").id, limit, offset));
  })
  .get("/:id", async (c) => {
    const call = await getCallById(c.req.param("id"), c.get("agent").id);
    if (!call) throw callNotFound();
    return c.json(call);
  })
  .get("/:id/recording", async (c) => {
    const callId = c.req.param("id");
    const call = await getCallById(callId, c.get("agent").id);
    if (!call) throw callNotFound();
    if (!call.recordingKey) {
      throw new ApiError(404, "This call has no recording.");
    }
    return c.json({ url: await getPresignedRecordingUrl(callId) });
  });
