import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import type { BusinessEnv } from "../../types.ts";
import { listCalls, getCallById } from "../../repositories/calls.ts";
import { getPresignedRecordingUrl } from "../../providers/storage.ts";
import { callsQuerySchema } from "../../schemas.ts";
import { idParam, query } from "../../validate.ts";

const callNotFound = () => new ApiError(404, "That call isn't here any more.");

export const calls = new Hono<BusinessEnv>()
  .get("/", query(callsQuerySchema), async (c) => {
    const { limit, offset } = c.req.valid("query");
    return c.json(await listCalls(c.get("business").id, limit, offset));
  })
  .get("/:id", idParam, async (c) => {
    const call = await getCallById(c.get("business").id, c.req.valid("param").id);
    if (!call) throw callNotFound();
    return c.json(call);
  })
  .get("/:id/recording", idParam, async (c) => {
    const callId = c.req.valid("param").id;
    const call = await getCallById(c.get("business").id, callId);
    if (!call) throw callNotFound();
    if (!call.recordingKey) {
      throw new ApiError(404, "This call has no recording.");
    }
    return c.json({ url: await getPresignedRecordingUrl(callId) });
  });
