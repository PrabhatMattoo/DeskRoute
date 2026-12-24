import { randomUUID } from "node:crypto";
import { llm } from "@livekit/agents";
import { parseResponse } from "hono/client";
import { z } from "zod";
import type { Call } from "./call.ts";
import { describeDate, describeTime } from "./spoken-time.ts";

const NO_CALENDAR =
  "The calendar could not be read, so no time can be offered. Tell the caller the team will call back, then call createEscalation with their request.";

export function createAgentTools(call: Call) {
  const { api, business } = call;

  /** A name given now beats one on file, because people correct themselves. */
  async function saveCallerName(spoken: string | null): Promise<string | null> {
    const name = spoken?.trim();
    if (!name) return call.caller.name;
    await parseResponse(api.caller.$put({ json: { name } }));
    call.caller.name = name;
    return name;
  }

  const conversation = {
    createEscalation: llm.tool({
      description:
        "Records one question for the business owner to answer after the call ends. " +
        "Use it for a question the services, hours and knowledge above leave unanswered, and for a request this agent has no way to carry out. " +
        "The tool writes the question down and returns; speaking to the caller stays with the agent, so say the fallback line and take the caller's name first. " +
        "Records at most one entry per question per call.",
      parameters: z.object({
        question: z.string().describe("The caller's question, in the words they used."),
        callerName: z
          .string()
          .nullable()
          .describe(
            "The name of the person to ring back, for example Dana. Null when the caller was asked and declined.",
          ),
        transcriptExcerpt: z
          .string()
          .nullable()
          .describe(
            "Up to two sentences of surrounding conversation. Null when the question stands on its own.",
          ),
      }),
      execute: async ({ question, callerName, transcriptExcerpt }, { ctx }) => {
        ctx.speechHandle.allowInterruptions = false;
        const name = await saveCallerName(callerName);
        await parseResponse(
          api.questions.$post({
            json: { question, callerName: name, transcriptExcerpt },
          }),
        );
        call.wasEscalated = true;
        return { escalated: true };
      },
    }),

    rememberCallerName: llm.tool({
      description:
        "Stores a name the caller offered in conversation, so a later call greets them by it. " +
        "Use it for a name the caller said of their own accord. " +
        "Booking takes its own name, so a booking needs no call here. " +
        "Stores at most one name per call.",
      parameters: z.object({
        name: z
          .string()
          .describe(
            "The caller's name as spoken, for example Dana. A first name on its own is enough.",
          ),
      }),
      execute: async ({ name }) => {
        const { saved } = await parseResponse(api.caller.$put({ json: { name } }));
        if (saved) call.caller.name = name.trim();
        return { saved };
      },
    }),

    lookupAppointments: llm.tool({
      description:
        "Returns the caller's upcoming appointments, found by the number they are calling from. " +
        "Use it when the caller asks about a booking they already hold. " +
        "Returns an empty list and a message when the number is withheld or no booking stands.",
      parameters: z.object({}),
      execute: async () => {
        if (!call.caller.phone) {
          return {
            appointments: [],
            message:
              "This caller's number is withheld, so their bookings cannot be looked up. " +
              "Ask the caller which number the appointment was booked under.",
          };
        }
        const appointments = await parseResponse(api.appointments.$get());
        for (const { id } of appointments) call.readOut.add(id);
        return appointments.length > 0
          ? { appointments }
          : { appointments, message: "This number holds no upcoming appointments." };
      },
    }),

    cancelAppointment: llm.tool({
      description:
        "Cancels one appointment and removes its calendar entry. " +
        "Call it once the appointment details have been read back to the caller and the caller has confirmed the cancellation. " +
        "Returns an error when the id names no appointment for this business.",
      parameters: z.object({
        appointmentId: z
          .string()
          .describe("The id of the appointment, copied from lookupAppointments."),
      }),
      execute: async ({ appointmentId }) => {
        const cancelled =
          call.readOut.has(appointmentId) &&
          (await parseResponse(
            api.appointments[":id"].cancel.$post({ param: { id: appointmentId } }),
          ));
        if (!cancelled || !cancelled.cancelled) {
          return {
            error:
              "That id matches no appointment for this business. Call lookupAppointments and read the caller what it returns.",
          };
        }
        return { cancelled: true, appointmentId };
      },
    }),

    endCall: llm.tool({
      description:
        "Speaks the farewell and hangs up. " +
        "Call it once the caller has said they are finished, for example 'goodbye', 'thanks, that's all' or 'that's everything'.",
      parameters: z.object({}),
      execute: async (_params, { ctx }) => {
        const { farewell } = call.agent;
        if (farewell) {
          ctx.session.say(farewell, { allowInterruptions: false });
        }
        ctx.session.shutdown({ drain: true });
      },
    }),
  };

  const [firstName, ...otherNames] = call.services.map((s) => s.name);

  // A business with no services has nothing to offer a time for, and a tool the
  // model never receives is a tool it cannot reach for.
  if (firstName === undefined) return conversation;

  const catalogue = [firstName, ...otherNames].join(", ");

  return {
    ...conversation,

    checkAvailability: llm.tool({
      description:
        "Returns up to three bookable times for one service, each with a slot id. " +
        "Call it before naming any time to the caller, so every time spoken is one the business can keep. " +
        "Read the times aloud in plain words and hold each slot id for bookAppointment. " +
        "Returns an empty slot list and a note when the window holds nothing.",
      parameters: z.object({
        service: z
          .enum([firstName, ...otherNames])
          .describe("The service to find times for, chosen from this business's list."),
        preferredDate: z
          .string()
          .nullable()
          .describe(
            "The date the caller asked for, as YYYY-MM-DD, for example 2026-09-24. Null when the caller named no date.",
          ),
        partOfDay: z
          .enum(["morning", "afternoon", "evening"])
          .nullable()
          .describe(
            "The part of day the caller asked for. Null when the caller named none.",
          ),
      }),
      execute: async ({ service: name, preferredDate, partOfDay }) => {
        const service = call.services.find((s) => s.name === name);
        if (!service) {
          // A provider that leaves the enum unenforced can return a name the
          // catalogue never held, and a guess here books the wrong length.
          return {
            error: `"${name}" is not one of this business's services. Tell the caller what it does offer, from: ${catalogue}. Then ask which one they want.`,
          };
        }

        let found;
        try {
          found = await parseResponse(
            api.times.$get({
              query: {
                serviceId: service.id,
                ...(preferredDate && { date: preferredDate }),
                ...(partOfDay && { partOfDay }),
              },
            }),
          );
        } catch (err) {
          console.error("[agent] could not look up times:", err);
          return { error: NO_CALENDAR };
        }

        switch (found.status) {
          case "no-calendar":
            return {
              error:
                "The calendar connection is not usable, so no time can be offered. Tell the caller the team will call back, then call createEscalation with their request.",
            };
          case "none-open":
            return {
              slots: [],
              note: `This business opens no ${service.name} time${
                preferredDate ? ` around ${describeDate(preferredDate)}` : ""
              }. Offer a callback, or ask the caller for another day.`,
            };
          case "full":
            return {
              slots: [],
              note: "Every time in that window is booked. Ask the caller for another day.",
            };
          case "offered":
            return {
              service: service.name,
              slots: found.times.map((start) => {
                const slotId = `slot_${call.offered.size + 1}`;
                call.offered.set(slotId, { service, start, appointmentId: randomUUID() });
                return { slotId, time: describeTime(start, business.timezone) };
              }),
              ...(found.closed && preferredDate
                ? {
                    note: `This business is closed on ${describeDate(preferredDate)}. Say so, then offer the times below.`,
                  }
                : {}),
            };
        }
      },
    }),

    bookAppointment: llm.tool({
      description:
        "Confirms a booking for a slot checkAvailability returned during this call. " +
        "Call it once the caller has chosen one of the times read to them and their name is known; ask 'Can I take your name?' when it is not. " +
        "Books only a slot id from this call, and returns an error when that slot has since been taken.",
      parameters: z.object({
        slotId: z
          .string()
          .describe(
            "The slot id the caller chose, copied from checkAvailability, for example slot_1.",
          ),
        callerName: z
          .string()
          .nullable()
          .describe(
            "The name the diary entry carries, for example Dana. Null when the caller was asked and declined.",
          ),
      }),
      execute: async ({ slotId, callerName }) => {
        const offer = call.offered.get(slotId);
        if (!offer) {
          return {
            error:
              "That slot id belongs to no time offered in this call. Call checkAvailability again and read the caller the times it returns.",
          };
        }

        let status;
        try {
          const name = await saveCallerName(callerName);
          ({ status } = await parseResponse(
            api.appointments.$post({
              json: {
                id: offer.appointmentId,
                serviceId: offer.service.id,
                start: offer.start,
                callerName: name,
              },
            }),
          ));
        } catch (err) {
          console.error("[agent] could not book:", err);
          return {
            error:
              "The booking could not be saved. Tell the caller the team will call back, then call createEscalation with their request.",
          };
        }

        switch (status) {
          case "confirmed":
            call.wasBooked = true;
            return {
              booked: true,
              time: describeTime(offer.start, business.timezone),
            };
          case "requested":
            call.wasBooked = true;
            return {
              booked: false,
              reason:
                "The request is saved and the team will confirm it. Tell the caller the time is held pending confirmation.",
            };
          case "taken":
          case "not-offered":
            return {
              error:
                "Another caller took that time during this call. Call checkAvailability again and read the caller the times it returns.",
            };
        }
      },
    }),
  };
}
