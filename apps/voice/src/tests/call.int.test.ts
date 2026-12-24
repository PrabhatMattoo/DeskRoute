/** The agent's tools against the real API and database, with only Google and the model stood in for. */
import { initializeLogger, llm, log, voice } from "@livekit/agents";
import { app } from "api/app";
import { makeOpenBusiness } from "api/tests/calls";
import { fakeGoogle } from "api/tests/fake-google";
import { rowsOf } from "api/tests/factories";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openCall } from "../api.ts";
import { startCall } from "../receptionist/call.ts";
import { createAgentTools } from "../receptionist/tools.ts";
import { endCall } from "../session/end-call.ts";

initializeLogger({ pretty: false, level: "silent" });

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
  const call = startCall(opened, api, log());
  const tools = createAgentTools(call);
  if (!("checkAvailability" in tools)) throw new Error("this business has a service");
  const run = { ctx: { speechHandle: {} } } as never;
  return { google, call, tools, run };
}

const TOMORROW = { service: "Colour", preferredDate: "2026-10-08", partOfDay: null };

describe("a call that books", () => {
  it("offers times as they are said, books the one chosen, reads it back and cancels it", async () => {
    const { google, call, tools, run } = await answerCall();

    expect(await tools.checkAvailability.execute(TOMORROW, run)).toEqual({
      service: "Colour",
      slots: [
        { slotId: "slot_1", time: "Thu Oct 8, 9:00 AM" },
        { slotId: "slot_2", time: "Thu Oct 8, 9:15 AM" },
        { slotId: "slot_3", time: "Thu Oct 8, 9:30 AM" },
      ],
    });
    expect(
      await tools.bookAppointment.execute({ slotId: "slot_2", callerName: "Dana" }, run),
    ).toEqual({ booked: true, time: "Thu Oct 8, 9:15 AM" });
    expect(call.wasBooked).toBe(true);
    expect([...google.events.values()]).toMatchObject([
      { summary: "Colour 9:15–10:15 AM — Dana" },
    ]);

    const looked = await tools.lookupAppointments.execute({}, run);
    const { id } = looked.appointments[0]!;
    expect(
      await tools.cancelAppointment.execute({ appointmentId: id }, run),
    ).toMatchObject({ cancelled: true });
    expect(google.events.size).toBe(0);
  });

  it("says so when somebody else took the time first", async () => {
    const { google, call, tools, run } = await answerCall();
    await tools.checkAvailability.execute(TOMORROW, run);
    google.events.set("new", {
      summary: "Dentist",
      start: { dateTime: "2026-10-08T13:00:00Z" },
      end: { dateTime: "2026-10-08T14:00:00Z" },
    });

    const answer = await tools.bookAppointment.execute(
      { slotId: "slot_1", callerName: null },
      run,
    );

    expect(answer).toHaveProperty("error");
    expect(call.wasBooked).toBe(false);
  });
});

describe("what the model makes up", () => {
  it("cannot book a time or cancel a booking it was never given", async () => {
    const { tools, run } = await answerCall();
    expect(
      await tools.bookAppointment.execute({ slotId: "slot_1", callerName: null }, run),
    ).toHaveProperty("error");
    expect(
      await tools.cancelAppointment.execute({ appointmentId: "made-up" }, run),
    ).toHaveProperty("error");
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
      { question: "Is there parking?", callerName: null, transcriptExcerpt: null },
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
