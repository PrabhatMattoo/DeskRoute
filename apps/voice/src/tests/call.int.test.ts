/** The agent's tools against the real API and database, with only Google and the model stood in for. */
import { llm, voice } from "@livekit/agents";
import { app } from "api/app";
import { makeOpenBusiness } from "api/tests/calls";
import { fakeGoogle } from "api/tests/fake-google";
import { rowsOf } from "api/tests/factories";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ZodType } from "zod";
import { openCall } from "../api.ts";
import { log } from "../log.ts";
import { startCall } from "../receptionist/call.ts";
import { createAgentTools } from "../receptionist/tools.ts";
import { endCall } from "../session/end-call.ts";

/** Wednesday 7 October 2026, 10:00 in New York. */
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-10-07T14:00:00Z"), toFake: ["Date"] });
  return () => void vi.useRealTimers();
});

const throughApp: typeof fetch = async (input, init) => app.request(input, init);

async function answerCall(callerPhone: string | null = "+14155550123") {
  const google = fakeGoogle();
  const { number } = await makeOpenBusiness();
  const { opened, api } = await openCall(
    {
      callId: crypto.randomUUID(),
      roomName: "room-1",
      dialledNumber: number,
      callerPhone,
    },
    throughApp,
  );
  const call = startCall(opened, api, log);
  const tools = createAgentTools(call);
  if (!("checkAvailability" in tools)) throw new Error("this business has a service");
  const run = { ctx: { disallowInterruptions: vi.fn() } } as never;
  return { google, call, tools, run };
}

const TOMORROW = { service: "Colour", preferredDate: "2026-10-08", partOfDay: null };

type Offer = { times: { slotId: string; time: string }[] };
type Booking = { appointmentId: string; time: string; result: string };

describe("booking", () => {
  it("offers, books, reads back and cancels, with every time in the business's own words", async () => {
    const { google, call, tools, run } = await answerCall();

    const offered = await tools.checkAvailability.execute(TOMORROW, run);
    expect(offered).toEqual({
      service: "Colour",
      times: [
        { slotId: "slot_1", time: "Thu Oct 8, 9:00 AM" },
        { slotId: "slot_2", time: "Thu Oct 8, 9:15 AM" },
        { slotId: "slot_3", time: "Thu Oct 8, 9:30 AM" },
      ],
    });
    const booked = await tools.bookAppointment.execute(
      { slotId: "slot_2", callerName: "Dana" },
      run,
    );
    expect(booked).toMatchObject({ time: "Thu Oct 8, 9:15 AM", service: "Colour" });
    expect([...google.events.values()]).toMatchObject([
      { summary: "Colour 9:15–10:15 AM — Dana" },
    ]);

    const found = await tools.lookupAppointments.execute({}, run);
    expect(found).toEqual([
      {
        appointmentId: booked.appointmentId,
        service: "Colour",
        time: "Thu Oct 8, 9:15 AM",
        status: "confirmed",
      },
    ]);
    // A model left to convert a time gets it wrong, so none may reach it as an instant.
    expect(JSON.stringify([offered, booked, found])).not.toMatch(/\d{2}:\d{2}:\d{2}|Z"/);

    await tools.cancelAppointment.execute({ appointmentId: booked.appointmentId }, run);
    expect(google.events.size).toBe(0);
    expect(call.wasBooked).toBe(true);
  });

  it("lets a caller cancel and take the same time again, even with their number withheld", async () => {
    const { tools, run } = await answerCall(null);
    const bookFirst = async () => {
      const { times } = (await tools.checkAvailability.execute(TOMORROW, run)) as Offer;
      return (await tools.bookAppointment.execute(
        { slotId: times[0]!.slotId, callerName: "Dana" },
        run,
      )) as Booking;
    };
    const { appointmentId } = await bookFirst();
    await tools.cancelAppointment.execute({ appointmentId }, run);

    expect((await bookFirst()).time).toBe("Thu Oct 8, 9:00 AM");
    expect(await rowsOf("appointments")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "cancelled" }),
        expect.objectContaining({ status: "confirmed" }),
      ]),
    );
  });

  it("does not claim a time that is only a request", async () => {
    const { google, call, tools, run } = await answerCall();
    await tools.checkAvailability.execute(TOMORROW, run);
    google.down.add("write");

    const { result } = await tools.bookAppointment.execute(
      { slotId: "slot_1", callerName: null },
      run,
    );

    expect(result).toMatch(/^Not booked yet/);
    expect(call.wasBooked).toBe(true);
  });

  it("sends the caller to other times when this one was taken", async () => {
    const { google, call, tools, run } = await answerCall();
    await tools.checkAvailability.execute(TOMORROW, run);
    google.events.set("new", {
      summary: "Dentist",
      start: { dateTime: "2026-10-08T13:00:00Z" },
      end: { dateTime: "2026-10-08T14:00:00Z" },
    });

    await expect(
      tools.bookAppointment.execute({ slotId: "slot_1", callerName: null }, run),
    ).rejects.toThrow("just been taken");
    expect(call.wasBooked).toBe(false);
  });

  it("says a day is closed before offering another", async () => {
    const { tools, run } = await answerCall();
    const saturday = { ...TOMORROW, preferredDate: "2026-10-10" };
    expect(await tools.checkAvailability.execute(saturday, run)).toMatchObject({
      note: expect.stringContaining("closed on Saturday, October 10"),
      times: [{ time: "Mon Oct 12, 9:00 AM" }, {}, {}],
    });
  });
});

describe("what the model makes up", () => {
  it("cannot book a time, cancel a booking or search a date it was never given", async () => {
    const { tools, run } = await answerCall();
    await expect(
      tools.bookAppointment.execute({ slotId: "slot_1", callerName: null }, run),
    ).rejects.toThrow("checkAvailability");
    await expect(
      tools.cancelAppointment.execute({ appointmentId: "made-up" }, run),
    ).rejects.toThrow("lookupAppointments");
    // LiveKit types this as any schema, and it is the Zod one the tool was given.
    const parameters = tools.checkAvailability.parameters as unknown as ZodType;
    expect(parameters.safeParse({ ...TOMORROW, preferredDate: "Tuesday" }).success).toBe(
      false,
    );
  });
});

describe("a business with no services", () => {
  it("gives the model no booking tools", async () => {
    const { call } = await answerCall();
    const names = Object.keys(createAgentTools({ ...call, services: [] }));
    expect(names).not.toContain("checkAvailability");
    expect(names).not.toContain("bookAppointment");
    expect(names).toContain("createEscalation");
  });
});

describe("the end of a call", () => {
  const history = llm.ChatContext.empty();
  history.addMessage({ role: "assistant", content: "How can I help?" });
  history.addMessage({ role: "user", content: "Is there parking?" });

  const transcript = [
    { role: "assistant", text: "How can I help?" },
    { role: "user", text: "Is there parking?" },
  ];

  it("is saved before the summary is asked for, and kept when that fails", async () => {
    const { call, tools, run } = await answerCall();
    await tools.createEscalation.execute(
      { question: "Is there parking?", callerName: null },
      run,
    );
    let savedFirst: unknown;

    await endCall(call, history, voice.CloseReason.PARTICIPANT_DISCONNECTED, async () => {
      savedFirst = await rowsOf("calls");
      throw new Error("model unavailable");
    });

    expect(savedFirst).toMatchObject([{ outcome: "escalated", transcript }]);
    expect(await rowsOf("calls")).toMatchObject([
      { outcome: "escalated", summary: null },
    ]);
  });

  it("is abandoned when the caller left without a word", async () => {
    const { call } = await answerCall();
    const greetingOnly = llm.ChatContext.empty();
    greetingOnly.addMessage({ role: "assistant", content: "How can I help?" });

    await endCall(
      call,
      greetingOnly,
      voice.CloseReason.PARTICIPANT_DISCONNECTED,
      async () => "",
    );

    expect(await rowsOf("calls")).toMatchObject([{ outcome: "abandoned" }]);
  });
});
