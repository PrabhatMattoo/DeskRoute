import { randomUUID } from "node:crypto";
import { llm } from "@livekit/agents";
import { parseResponse } from "hono/client";
import { Temporal } from "temporal-polyfill";
import { z } from "zod";
import type { AskedTimes, Service } from "../api.ts";
import { canBook, type Call, type OfferedTime } from "./call.ts";
import { describeDate, describeTime, speakTime } from "./spoken-time.ts";

const PASS_ON =
  "Offer to pass the request on to the team. If the caller agrees, ask for their name, and use leaveQuestion once they have answered.";

const NO_TIMES = `No time can be booked right now. Say that you can't book a time yourself at the moment. ${PASS_ON}`;

const UNKNOWN_APPOINTMENT =
  "No appointment has that id. Use lookupAppointments, and use an id it returns.";

const UNKNOWN_SLOT =
  "No time in this call has that slot id. Use checkAvailability, and use a slot id it returns.";

const knownAppointment = z
  .string()
  .describe(
    "The id of the appointment, copied exactly from lookupAppointments or bookAppointment.",
  );

const chosenSlot = z
  .string()
  .describe(
    "The slot id of the time the caller chose, copied exactly from checkAvailability, for example slot_1.",
  );

/** `.claude/rules/prompts.md` says how each of these strings is written. */
export function createAgentTools(call: Call) {
  const { api, business } = call;
  const { ToolError } = llm;

  /** The log holds what failed. The model hears only what to do next. */
  async function attempt<T>(
    request: Promise<T>,
    failure: string,
    advice: string,
  ): Promise<T> {
    try {
      return await request;
    } catch (err) {
      call.log.error({ err }, failure);
      throw new ToolError(advice);
    }
  }

  /** What is free around what the caller asked for, or a sentence that says why nothing is. */
  async function findTimes(service: Service, asked: AskedTimes) {
    const { date, time } = asked;
    const found = await attempt(
      parseResponse(api.times.$get({ query: { serviceId: service.id, ...asked } })),
      "Could not look up times",
      NO_TIMES,
    );

    const day = date && describeDate(date);
    switch (found.status) {
      case "no-calendar":
        throw new ToolError(NO_TIMES);
      case "past":
        return `${day} has already passed. Tell the caller so, and ask which day they mean.`;
      case "none-open":
        return `No ${service.name} can be booked${day ? ` on ${day}` : " in the next two weeks"}. Tell the caller so, and ask for another day.`;
      case "full":
        return `Every ${service.name} time${day ? ` on ${day}` : " in the next two weeks"} is taken. Tell the caller so, and ask for another day.`;
      case "offered":
        return {
          ...(found.closed && {
            note: `The business is closed on ${day}. Say so first, then offer the times below.`,
          }),
          ...(time && {
            askedTime: `${speakTime(time)} is ${found.isAskedTimeFree ? "free" : "not free. Say so first, then offer the times below"}.`,
          }),
          service: service.name,
          times: found.times.map((start) => {
            const slotId = `slot_${call.offered.size + 1}`;
            call.offered.set(slotId, { service, start, appointmentId: randomUUID() });
            return { slotId, time: describeTime(start, business.timezone) };
          }),
        };
    }
  }

  /** The nearest other times, since a model told to look for them may only say that it will. */
  async function answerTaken(
    result: string,
    { service, start }: OfferedTime,
    movingId?: string,
  ) {
    const wanted = Temporal.Instant.from(start).toZonedDateTimeISO(business.timezone);
    const found = await findTimes(service, {
      date: wanted.toPlainDate().toString(),
      time: wanted.toPlainTime().toString({ smallestUnit: "minute" }),
      movingId,
    });
    return typeof found === "string"
      ? { result: `${result} ${found}` }
      : { result, ...found };
  }

  const callerName = (spoken: string | null) => {
    call.caller.name = spoken?.trim() || call.caller.name;
    return call.caller.name;
  };

  const conversation = {
    leaveQuestion: llm.tool({
      description:
        "Passes one question or request on to the team, who reply after the call. " +
        "Use this tool when the facts in the instructions leave a question unanswered, or when the caller agrees to have a request passed on. " +
        "Ask for the caller's name first, and use this tool after the caller has answered. " +
        "It says nothing to the caller, and it does not know when the team will reply.",
      parameters: z.object({
        question: z
          .string()
          .describe(
            "The question or request in the caller's words, with any day and time they asked for, for example: Can I have a haircut on Tuesday at 2 PM?",
          ),
        callerName: z
          .string()
          .nullable()
          .describe(
            "The caller's name, for example Dana. Null when the caller was asked and declined.",
          ),
      }),
      execute: async (asked, { ctx }) => {
        ctx.disallowInterruptions();
        await attempt(
          parseResponse(
            api.questions.$post({
              json: { ...asked, callerName: callerName(asked.callerName) },
            }),
          ),
          "Could not save the question",
          "The question was not saved. Tell the caller that it could not be passed on, and ask them to call again later.",
        );
        call.leftQuestion = true;
        return "The question is saved. Tell the caller that the team will get back to them.";
      },
    }),

    rememberCallerName: llm.tool({
      description:
        "Saves the caller's name for their next call. " +
        "Use this tool when the caller gives their name without booking an appointment or leaving a question, since both of those save the name too. " +
        "It returns saved: false when the caller's phone number is hidden, which changes nothing about the conversation.",
      parameters: z.object({
        name: z
          .string()
          .describe("The name as the caller said it, for example Dana or Dana Fern."),
      }),
      execute: async ({ name }) =>
        attempt(
          parseResponse(api.caller.$put({ json: { name: callerName(name) ?? name } })),
          "Could not save the caller's name",
          "The name was not saved, which changes nothing for the caller. Continue the conversation.",
        ),
    }),

    lookupAppointments: llm.tool({
      description:
        "Returns the caller's appointments on one day, with each time in the business's timezone. " +
        "Use this tool when the caller asks about an appointment they already have, or wants to move or cancel one. " +
        "Ask which day the appointment is on first, and use this tool after the caller has answered. " +
        "It finds only appointments on that day that were booked from the caller's number or earlier in this call.",
      parameters: z.object({
        date: z.iso
          .date()
          .describe("The day of the appointment, as YYYY-MM-DD, for example 2026-09-24."),
      }),
      execute: async ({ date }) => {
        const found = await attempt(
          parseResponse(api.appointments.$get({ query: { date } })),
          "Could not look up appointments",
          `No appointment can be looked up right now. Say that you can't look up the appointment at the moment. ${PASS_ON}`,
        );
        if (found.length === 0 && !call.caller.phone) {
          throw new ToolError(
            `The caller's phone number is hidden. Say that you can't find an appointment without the number it was booked from. ${PASS_ON}`,
          );
        }
        if (found.length === 0) {
          return `No appointment on ${describeDate(date)} was booked from this number. Tell the caller so, and ask whether it could be on another day.`;
        }
        return found.map(({ id, service, startTime, status }) => {
          call.known.add(id);
          return {
            appointmentId: id,
            service,
            time: startTime && describeTime(startTime, business.timezone),
            status:
              status === "confirmed" ? "confirmed" : "waiting for the team to confirm",
          };
        });
      },
    }),

    cancelAppointment: llm.tool({
      description:
        "Cancels one appointment. " +
        "Use this tool after you have said the appointment's service and time and the caller has agreed to cancel it. " +
        "It does not move an appointment to another time. " +
        "A cancelled appointment cannot be restored.",
      parameters: z.object({ appointmentId: knownAppointment }),
      execute: async ({ appointmentId }, { ctx }) => {
        ctx.disallowInterruptions();
        const { cancelled } = call.known.has(appointmentId)
          ? await attempt(
              parseResponse(
                api.appointments[":id"].cancel.$post({ param: { id: appointmentId } }),
              ),
              "Could not cancel",
              `It is not known whether the appointment was cancelled. Say that you could not confirm the cancellation. ${PASS_ON}`,
            )
          : { cancelled: false };
        if (!cancelled) throw new ToolError(UNKNOWN_APPOINTMENT);
        return "The appointment is cancelled. Tell the caller so, and ask whether there is anything else.";
      },
    }),

    endCall: llm.tool({
      description:
        "Says the business's goodbye and hangs up. " +
        "Use this tool when the caller says goodbye, or says there is nothing else, for example 'that's all, thanks'. " +
        "It speaks the goodbye itself, so write no words of your own in the same turn.",
      parameters: z.object({}),
      execute: async (_none, { ctx }) => {
        ctx.session.say(call.agent.farewell || "Goodbye.", {
          allowInterruptions: false,
        });
        ctx.session.shutdown({ drain: true });
      },
    }),
  };

  const [firstName, ...otherNames] = canBook(call)
    ? call.services.map((s) => s.name)
    : [];

  // A tool the model never receives is a tool it cannot reach for.
  if (firstName === undefined) return conversation;

  return {
    ...conversation,

    checkAvailability: llm.tool({
      description:
        "Returns up to three free times for a service, each with a slot id, in the business's timezone. " +
        "Use this tool before you name any time to the caller, and again whenever the caller names another day or time. " +
        "Other times can be free too, so say that a time is not free only when the result says so. " +
        "When no time is free, it returns a sentence that says why and what to do.",
      parameters: z.object({
        service: z
          .enum([firstName, ...otherNames])
          .describe("The service the caller wants, exactly as it is listed."),
        preferredDate: z.iso
          .date()
          .nullable()
          .describe(
            "The date the caller asked for, as YYYY-MM-DD, for example 2026-09-24. Null when the caller named no date.",
          ),
        partOfDay: z
          .enum(["morning", "afternoon", "evening"])
          .nullable()
          .describe(
            "The part of the day the caller asked for: morning is before 12, afternoon is 12 to 5, evening is after 5. Null when the caller named none.",
          ),
        preferredTime: z.iso
          .time({ precision: -1 })
          .nullable()
          .describe(
            "The time the caller asked for, on a 24-hour clock as HH:MM, for example 14:00 for two in the afternoon. Null when the caller named no time.",
          ),
        movingAppointmentId: z
          .string()
          .nullable()
          .describe(
            "The id of the appointment the caller wants to move, copied exactly from lookupAppointments or bookAppointment. Null for a new booking.",
          ),
      }),
      execute: async ({
        service: name,
        preferredDate,
        partOfDay,
        preferredTime,
        movingAppointmentId: movingId,
      }) => {
        if (movingId && !call.known.has(movingId)) {
          throw new ToolError(UNKNOWN_APPOINTMENT);
        }
        // A provider that leaves the enum unenforced can return a name that is not listed.
        const service = call.services.find((s) => s.name === name);
        if (!service) {
          throw new ToolError(
            `"${name}" is not a listed service. Ask the caller which of these they want: ${[firstName, ...otherNames].join(", ")}.`,
          );
        }

        return findTimes(service, {
          date: preferredDate ?? undefined,
          partOfDay: partOfDay ?? undefined,
          time: preferredTime ?? undefined,
          movingId: movingId ?? undefined,
        });
      },
    }),

    bookAppointment: llm.tool({
      description:
        "Books a new appointment at one time that checkAvailability returned in this call. " +
        "Use this tool after the caller has chosen a time and has answered when asked for their name. " +
        "It returns whether the time is booked or the team still has to confirm it, so tell the caller only what the result says. " +
        "When somebody else has just taken the time, it books nothing and returns other free times. " +
        "It does not move an appointment the caller already has.",
      parameters: z.object({
        slotId: chosenSlot,
        callerName: z
          .string()
          .nullable()
          .describe(
            "The name for the appointment, for example Dana. Null when the caller was asked and declined.",
          ),
      }),
      execute: async ({ slotId, callerName: spoken }, { ctx }) => {
        ctx.disallowInterruptions();
        const offer = call.offered.get(slotId);
        if (!offer) throw new ToolError(UNKNOWN_SLOT);

        const { status } = await attempt(
          parseResponse(
            api.appointments.$post({
              json: {
                id: offer.appointmentId,
                serviceId: offer.service.id,
                start: offer.start,
                callerName: callerName(spoken),
              },
            }),
          ),
          "Could not book",
          `It is not known whether the appointment was booked. Say that you could not confirm the booking. ${PASS_ON}`,
        );

        if (status === "taken" || status === "not-offered") {
          return answerTaken("Not booked. That time has just been taken.", offer);
        }
        call.wasBooked = true;
        call.known.add(offer.appointmentId);
        return {
          appointmentId: offer.appointmentId,
          service: offer.service.name,
          time: describeTime(offer.start, business.timezone),
          result:
            status === "confirmed"
              ? "Booked. Tell the caller the service and the time."
              : "Not booked yet. Tell the caller that the request is saved and the team will call to confirm the time.",
        };
      },
    }),

    rescheduleAppointment: llm.tool({
      description:
        "Moves an appointment the caller already has to a time that checkAvailability returned in this call. " +
        "Use this tool after the caller has chosen the new time. " +
        "When somebody else has just taken the new time, the appointment keeps its old time and the tool returns other free times. " +
        "It does not make a second appointment.",
      parameters: z.object({ appointmentId: knownAppointment, slotId: chosenSlot }),
      execute: async ({ appointmentId, slotId }, { ctx }) => {
        ctx.disallowInterruptions();
        if (!call.known.has(appointmentId)) throw new ToolError(UNKNOWN_APPOINTMENT);
        const offer = call.offered.get(slotId);
        if (!offer) throw new ToolError(UNKNOWN_SLOT);

        const { status } = await attempt(
          parseResponse(
            api.appointments[":id"].time.$put({
              param: { id: appointmentId },
              json: { serviceId: offer.service.id, start: offer.start },
            }),
          ),
          "Could not reschedule",
          `It is not known whether the appointment was moved. Say that you could not confirm the new time. ${PASS_ON}`,
        );

        switch (status) {
          case "taken":
          case "not-offered":
            return answerTaken(
              "Not moved. That time has just been taken, and the appointment keeps its old time.",
              offer,
              appointmentId,
            );
          case "unknown":
            throw new ToolError(UNKNOWN_APPOINTMENT);
          case "unreadable":
            throw new ToolError(
              `The appointment was not moved. Say that it keeps its old time. ${PASS_ON}`,
            );
          case "moved":
            call.wasBooked = true;
            return {
              appointmentId,
              service: offer.service.name,
              time: describeTime(offer.start, business.timezone),
              result: "Moved. Tell the caller the service and the new time.",
            };
        }
      },
    }),
  };
}
