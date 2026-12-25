import { Hono, type Context } from "hono";
import { ApiError } from "../../api-error.ts";
import { book, cancel, findTimes } from "../../booking.ts";
import { signCallPass, type CallPass } from "../../call-pass.ts";
import { buildGreeting } from "../../domain/disclosure.ts";
import { log } from "../../log.ts";
import { recordingEnabled, startCallRecording } from "../../providers/storage.ts";
import { getUpcomingByPhone } from "../../repositories/appointments.ts";
import {
  getBusinessById,
  getBusinessByPhoneNumber,
} from "../../repositories/businesses.ts";
import { setCallerName, upsertCaller } from "../../repositories/callers.ts";
import {
  createCall,
  finishCall,
  saveCallSummary,
  setRecordingKey,
} from "../../repositories/calls.ts";
import { createEscalation } from "../../repositories/escalations.ts";
import { listKnowledgeForPrompt } from "../../repositories/knowledge.ts";
import { getService, listServices } from "../../repositories/services.ts";
import {
  availabilityQuerySchema,
  bookingSchema,
  callEndSchema,
  callerNameSchema,
  callOpenSchema,
  callSummarySchema,
  questionSchema,
} from "../../schemas.ts";
import type { CallEnv } from "../../types.ts";
import { body, idParam, query } from "../../validate.ts";

/** Beside the call and not in its way, since the caller is waiting for the greeting. */
async function record(businessId: string, callId: string, room: string): Promise<void> {
  try {
    await setRecordingKey(businessId, callId, await startCallRecording(room, callId));
  } catch (err) {
    log.error({ err, businessId, callId }, "Could not start the recording");
  }
}

/** A name given now beats one on file, because people correct themselves. */
async function rememberName(c: Context<CallEnv>, name: string | null): Promise<boolean> {
  const { callerId } = c.get("call");
  if (!name || !callerId) return false;
  return (await setCallerName(c.get("business").id, callerId, name)) !== null;
}

/** Everything the agent needs to answer, in one request, since the caller waits for it. */
export const openCall = new Hono().post("/", body(callOpenSchema), async (c) => {
  const input = c.req.valid("json");
  const business =
    "testBusinessId" in input
      ? await getBusinessById(input.testBusinessId)
      : await getBusinessByPhoneNumber(input.dialledNumber);
  if (!business) throw new ApiError(404, "No business answers that number.");

  const recorded = recordingEnabled(business);
  const greeting = buildGreeting(business.agentGreeting, recorded);
  const [services, knowledge, caller] = await Promise.all([
    listServices(business.id),
    listKnowledgeForPrompt(business.id),
    "testBusinessId" in input ? null : upsertCaller(business.id, input.callerPhone),
  ]);

  const pass: CallPass = {
    businessId: business.id,
    callId: null,
    callerId: caller?.id ?? null,
    callerPhone: caller?.phoneNumber ?? null,
  };
  if (!("testBusinessId" in input)) {
    pass.callId = input.callId;
    const isNew = await createCall(business.id, {
      id: input.callId,
      callerId: pass.callerId,
      callerPhone: pass.callerPhone,
      roomName: input.roomName,
      disclosureVersion: greeting.version,
    });
    if (isNew && recorded) void record(business.id, input.callId, input.roomName);
  }

  return c.json({
    pass: await signCallPass(pass),
    greeting: greeting.text,
    business: {
      id: business.id,
      name: business.name,
      industry: business.industry,
      description: business.description,
      timezone: business.timezone,
      hours: business.businessHours,
      takesBookings: business.calendarAccountId !== null,
    },
    agent: {
      name: business.agentName,
      farewell: business.agentFarewell,
      fallback: business.agentFallback,
    },
    services,
    knowledge,
    caller: { phone: pass.callerPhone, name: caller?.name ?? null },
  });
});

/** What the agent does during the call its pass was made for. */
export const duringCall = new Hono<CallEnv>()
  .put("/caller", body(callerNameSchema), async (c) =>
    c.json({ saved: await rememberName(c, c.req.valid("json").name) }),
  )
  .post("/questions", body(questionSchema), async (c) => {
    const asked = c.req.valid("json");
    const { callId, callerId, callerPhone } = c.get("call");
    await rememberName(c, asked.callerName);
    await createEscalation(c.get("business").id, {
      callId,
      callerId,
      callerPhone,
      ...asked,
    });
    return c.body(null, 204);
  })
  .get("/times", query(availabilityQuerySchema), async (c) => {
    const { serviceId, date, partOfDay } = c.req.valid("query");
    const business = c.get("business");
    const service = await getService(business.id, serviceId);
    if (!service) throw new ApiError(404, "That service isn't here any more.");
    return c.json(
      await findTimes(business, service, {
        date: date ?? null,
        partOfDay: partOfDay ?? null,
      }),
    );
  })
  .get("/appointments", async (c) => {
    const { callerPhone } = c.get("call");
    return c.json(
      callerPhone ? await getUpcomingByPhone(c.get("business").id, callerPhone) : [],
    );
  })
  .post("/appointments", body(bookingSchema), async (c) => {
    const { serviceId, start, id, callerName } = c.req.valid("json");
    const business = c.get("business");
    const service = await getService(business.id, serviceId);
    if (!service) throw new ApiError(404, "That service isn't here any more.");
    await rememberName(c, callerName);
    const { callerId, callerPhone } = c.get("call");
    return c.json({
      status: await book(business, {
        id,
        service,
        start: new Date(start),
        callerId,
        callerPhone,
        callerName,
      }),
    });
  })
  .post("/appointments/:id/cancel", idParam, async (c) =>
    c.json({
      cancelled: (await cancel(c.get("business"), c.req.valid("param").id)) !== null,
    }),
  )
  .post("/end", body(callEndSchema), async (c) => {
    const { callId } = c.get("call");
    if (callId) await finishCall(c.get("business").id, callId, c.req.valid("json"));
    return c.body(null, 204);
  })
  .put("/summary", body(callSummarySchema), async (c) => {
    const { callId } = c.get("call");
    if (callId) {
      await saveCallSummary(c.get("business").id, callId, c.req.valid("json").summary);
    }
    return c.body(null, 204);
  });
