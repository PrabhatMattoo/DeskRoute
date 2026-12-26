import { Hono, type Context } from "hono";
import { ApiError } from "../../api-error.ts";
import { book, cancel, findTimes, move } from "../../booking.ts";
import { signCallPass, type CallPass } from "../../call-pass.ts";
import { buildGreeting } from "../../domain/disclosure.ts";
import { log } from "../../log.ts";
import { recordingEnabled, startCallRecording } from "../../providers/storage.ts";
import { addDays, zonedWallClockToUtc } from "../../domain/scheduling.ts";
import { getCallersAppointment, listUpcoming } from "../../repositories/appointments.ts";
import { getBusinessById } from "../../repositories/businesses.ts";
import { setCallerName, upsertCaller } from "../../repositories/callers.ts";
import {
  createCall,
  finishCall,
  saveCallSummary,
  setRecordingKey,
} from "../../repositories/calls.ts";
import { modelsForCall } from "../../repositories/integrations.ts";
import { takeCallOn } from "../../repositories/phone-numbers.ts";
import { createQuestion, listAnswersForPrompt } from "../../repositories/questions.ts";
import { getService, listServices } from "../../repositories/services.ts";
import {
  appointmentsOnQuerySchema,
  availabilityQuerySchema,
  bookingSchema,
  callEndSchema,
  callerNameSchema,
  callOpenSchema,
  callSummarySchema,
  moveSchema,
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

async function serviceOf(c: Context<CallEnv>, serviceId: string) {
  const service = await getService(c.get("business").id, serviceId);
  if (!service) throw new ApiError(404, "That service isn't here any more.");
  return service;
}

/** A forwarded call can show the business's own number, which would make every caller the same person. */
async function answerFor(dialledNumber: string, callerPhone: string | null) {
  const line = await takeCallOn(dialledNumber);
  if (!line) return { business: null, callerPhone: null };
  const isOwnNumber = callerPhone === line.e164 || callerPhone === line.forwardedFrom;
  return {
    business: await getBusinessById(line.businessId),
    callerPhone: isOwnNumber ? null : callerPhone,
  };
}

/** Everything the agent needs to answer, in one request, since the caller waits for it. */
export const openCall = new Hono().post("/", body(callOpenSchema), async (c) => {
  const input = c.req.valid("json");
  const isTest = "testBusinessId" in input;
  const { business, callerPhone } = isTest
    ? { business: await getBusinessById(input.testBusinessId), callerPhone: null }
    : await answerFor(input.dialledNumber, input.callerPhone);
  if (!business) throw new ApiError(404, "No business answers that number.");

  const recorded = recordingEnabled(business);
  const greeting = buildGreeting(business.agentGreeting, recorded);
  const [models, services, answers, caller] = await Promise.all([
    modelsForCall(business),
    listServices(business.id),
    listAnswersForPrompt(business.id),
    upsertCaller(business.id, callerPhone),
  ]);

  const pass: CallPass = {
    businessId: business.id,
    callId: input.callId,
    callerId: caller?.id ?? null,
    callerPhone,
  };
  const isNew = await createCall(business.id, {
    id: input.callId,
    callerId: pass.callerId,
    callerPhone,
    roomName: input.roomName,
    disclosureVersion: greeting.version,
    isTest,
  });
  if (isNew && recorded) void record(business.id, input.callId, input.roomName);

  return c.json({
    pass: await signCallPass(pass),
    greeting: greeting.text,
    models,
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
    answers,
    caller: { phone: callerPhone, name: caller?.name ?? null },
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
    await createQuestion(c.get("business").id, {
      callId,
      callerId,
      callerPhone,
      ...asked,
    });
    return c.body(null, 204);
  })
  .get("/times", query(availabilityQuerySchema), async (c) => {
    const { serviceId, date, partOfDay, time, movingId } = c.req.valid("query");
    const business = c.get("business");
    const asked = {
      date: date ?? null,
      partOfDay: partOfDay ?? null,
      time: time ?? null,
    };
    const moving = movingId
      ? await getCallersAppointment(business.id, c.get("call"), movingId)
      : null;
    return c.json(
      await findTimes(business, await serviceOf(c, serviceId), asked, moving),
    );
  })
  .get("/appointments", query(appointmentsOnQuerySchema), async (c) => {
    const { id, timezone } = c.get("business");
    const { date } = c.req.valid("query");
    const midnight = (day: string) => zonedWallClockToUtc(day, "00:00", timezone);
    return c.json(
      await listUpcoming(id, c.get("call"), midnight(date), midnight(addDays(date, 1))),
    );
  })
  .post("/appointments", body(bookingSchema), async (c) => {
    const { serviceId, start, id, callerName } = c.req.valid("json");
    const service = await serviceOf(c, serviceId);
    await rememberName(c, callerName);
    const { callId, callerId, callerPhone } = c.get("call");
    return c.json({
      status: await book(c.get("business"), {
        id,
        service,
        start: new Date(start),
        callId,
        callerId,
        callerPhone,
        callerName,
      }),
    });
  })
  .put("/appointments/:id/time", idParam, body(moveSchema), async (c) => {
    const { serviceId, start } = c.req.valid("json");
    const to = { service: await serviceOf(c, serviceId), start: new Date(start) };
    const { id } = c.req.valid("param");
    return c.json({ status: await move(c.get("business"), c.get("call"), id, to) });
  })
  .post("/appointments/:id/cancel", idParam, async (c) =>
    c.json({
      cancelled: await cancel(c.get("business"), c.get("call"), c.req.valid("param").id),
    }),
  )
  .post("/end", body(callEndSchema), async (c) => {
    await finishCall(c.get("business").id, c.get("call").callId, c.req.valid("json"));
    return c.body(null, 204);
  })
  .put("/summary", body(callSummarySchema), async (c) => {
    const { summary } = c.req.valid("json");
    await saveCallSummary(c.get("business").id, c.get("call").callId, summary);
    return c.body(null, 204);
  });
