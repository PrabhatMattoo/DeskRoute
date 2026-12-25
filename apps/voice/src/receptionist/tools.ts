import { randomUUID } from "node:crypto";
import { llm } from "@livekit/agents";
import { parseResponse } from "hono/client";
import { z } from "zod";
import type { Call } from "./call.ts";
import { describeDate, describeTime } from "./spoken-time.ts";

const PASS_ON =
  "Tell the caller, offer to pass the request on to the team, and use createEscalation once they agree.";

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

  const callerName = (spoken: string | null) => {
    call.caller.name = spoken?.trim() || call.caller.name;
    return call.caller.name;
  };

  const conversation = {
    createEscalation: llm.tool({
      description:
        "Passes one question or request to the business owner, who replies after the call. " +
        "Use it when the facts in the instructions leave a question unanswered, when the caller wants a service that is not listed, or when another tool says to. " +
        "Ask for the caller's name first, and use it after they have answered. " +
        "It says nothing to the caller, and it cannot tell when the owner will reply.",
      parameters: z.object({
        question: z.string().describe("The question or request, in the caller's words."),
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
          "The question was not saved. Tell the caller it could not be passed on, and ask them to call again later.",
        );
        call.wasEscalated = true;
        return "The question is saved. Tell the caller the team will get back to them.";
      },
    }),

    rememberCallerName: llm.tool({
      description:
        "Saves the caller's name, so the next call can greet them by it. " +
        "Use it when the caller gives their name without booking or leaving a question, since those two save the name themselves. " +
        "It returns saved: false when the caller's number is withheld, which changes nothing about the conversation.",
      parameters: z.object({
        name: z
          .string()
          .describe("The name as the caller said it, for example Dana or Dana Fern."),
      }),
      execute: async ({ name }) =>
        attempt(
          parseResponse(api.caller.$put({ json: { name: callerName(name) ?? name } })),
          "Could not save the caller's name",
          "The name was not saved. Carry on with the conversation.",
        ),
    }),

    lookupAppointments: llm.tool({
      description:
        "Returns the caller's upcoming appointments, found by the number they are calling from, with each time in the business's timezone. " +
        "Use it when the caller asks about an appointment they already have, or wants to cancel one. " +
        "It does not find an appointment that was booked from another number.",
      parameters: z.object({}),
      execute: async () => {
        if (!call.caller.phone) {
          throw new ToolError(
            `The caller's number is withheld, so their appointments cannot be found. ${PASS_ON}`,
          );
        }
        const found = await attempt(
          parseResponse(api.appointments.$get()),
          "Could not look up appointments",
          `The appointments could not be read. ${PASS_ON}`,
        );
        if (found.length === 0) {
          return "No upcoming appointment was booked from this number. Tell the caller, and offer to book one.";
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
        "Cancels one appointment and removes it from the calendar. " +
        "Use it after reading the appointment's service and time to the caller and hearing them agree to cancel it. " +
        "It accepts an appointment id that lookupAppointments or bookAppointment returned in this call. " +
        "A cancelled appointment cannot be restored, though the same time can be booked again.",
      parameters: z.object({
        appointmentId: z
          .string()
          .describe(
            "The id of the appointment, copied exactly from lookupAppointments or bookAppointment.",
          ),
      }),
      execute: async ({ appointmentId }, { ctx }) => {
        ctx.disallowInterruptions();
        const { cancelled } = call.known.has(appointmentId)
          ? await attempt(
              parseResponse(
                api.appointments[":id"].cancel.$post({ param: { id: appointmentId } }),
              ),
              "Could not cancel",
              `It is not known whether the appointment was cancelled. Say that you could not confirm it. ${PASS_ON}`,
            )
          : { cancelled: false };
        if (!cancelled) {
          throw new ToolError(
            "No appointment has that id. Use lookupAppointments, and cancel with an id it returns.",
          );
        }
        return "The appointment is cancelled. Tell the caller, and ask whether there is anything else.";
      },
    }),

    endCall: llm.tool({
      description:
        "Says the business's goodbye and hangs up. " +
        "Use it when the caller says goodbye, or says there is nothing else, for example 'that's all, thanks'. " +
        "The tool speaks the goodbye, so write no words of your own in the same turn.",
      parameters: z.object({}),
      execute: async (_none, { ctx }) => {
        ctx.session.say(call.agent.farewell || "Goodbye.", {
          allowInterruptions: false,
        });
        ctx.session.shutdown({ drain: true });
      },
    }),
  };

  const [firstName, ...otherNames] = call.services.map((s) => s.name);

  // A business with no services has nothing to offer a time for, and a tool the
  // model never receives is a tool it cannot reach for.
  if (firstName === undefined) return conversation;

  return {
    ...conversation,

    checkAvailability: llm.tool({
      description:
        "Returns up to three times a service can be booked, each with a slot id, in the business's timezone. " +
        "Use it before naming any time to the caller, and again when the caller wants another day or part of the day. " +
        "Read the times to the caller and ask which one they want. " +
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
      }),
      execute: async ({ service: name, preferredDate, partOfDay }) => {
        // A provider that leaves the enum unenforced can return a name that is not listed.
        const service = call.services.find((s) => s.name === name);
        if (!service) {
          throw new ToolError(
            `"${name}" is not a listed service. Ask the caller which of these they want: ${[firstName, ...otherNames].join(", ")}.`,
          );
        }

        const found = await attempt(
          parseResponse(
            api.times.$get({
              query: {
                serviceId: service.id,
                ...(preferredDate && { date: preferredDate }),
                ...(partOfDay && { partOfDay }),
              },
            }),
          ),
          "Could not look up times",
          `The calendar could not be read, so no time can be offered. ${PASS_ON}`,
        );

        const day = preferredDate && describeDate(preferredDate);
        switch (found.status) {
          case "no-calendar":
            throw new ToolError(
              `The business's calendar is not connected, so no time can be offered. ${PASS_ON}`,
            );
          case "past":
            return `${day} has already passed. Tell the caller, and ask which day they mean.`;
          case "none-open":
            return `No ${service.name} can be booked${day ? ` on ${day}` : " in the next two weeks"}. Tell the caller, and ask for another day.`;
          case "full":
            return `Every ${service.name} time${day ? ` on ${day}` : " in the next two weeks"} is taken. Tell the caller, and ask for another day.`;
          case "offered":
            return {
              ...(found.closed && {
                note: `The business is closed on ${day}. Say so first, then offer the times below.`,
              }),
              service: service.name,
              times: found.times.map((start) => {
                const slotId = `slot_${call.offered.size + 1}`;
                call.offered.set(slotId, { service, start, appointmentId: randomUUID() });
                return { slotId, time: describeTime(start, business.timezone) };
              }),
            };
        }
      },
    }),

    bookAppointment: llm.tool({
      description:
        "Books one time that checkAvailability returned in this call. " +
        "Use it after the caller has chosen a time and has been asked for their name. " +
        "Its result says whether the time is booked or still has to be confirmed by the team, so tell the caller only what the result says. " +
        "It fails when the time has been taken in the meantime.",
      parameters: z.object({
        slotId: z
          .string()
          .describe(
            "The slot id of the time the caller chose, copied exactly from checkAvailability, for example slot_1.",
          ),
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
        if (!offer) {
          throw new ToolError(
            "No time in this call has that slot id. Use checkAvailability, and book a slot id it returns.",
          );
        }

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
          `It is not known whether the appointment was booked. Say that you could not confirm it. ${PASS_ON}`,
        );

        if (status === "taken" || status === "not-offered") {
          throw new ToolError(
            "That time has just been taken. Use checkAvailability now, before speaking. Then tell the caller the time has gone and offer the new ones.",
          );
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
              : "Not booked yet. Tell the caller the request is saved and the team will call to confirm the time.",
        };
      },
    }),
  };
}
