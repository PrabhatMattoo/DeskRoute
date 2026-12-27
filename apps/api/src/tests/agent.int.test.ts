import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { callers, calls, phoneNumbers, questions } from "../db/schema.ts";
import { makeAppointment, makeProviderKey, makeService } from "./helpers/factories.ts";
import {
  AGENT_API_KEY,
  CALLER,
  makeOpenBusiness,
  openCall,
  sendAsAgent,
} from "./helpers/calls.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const rowOf = async (callId: string) =>
  (await db.select().from(calls)).find((row) => row.id === callId);

describe("opening a call", () => {
  it("answers for the business whose number was dialled", async () => {
    const { business, number } = await makeOpenBusiness({ name: "Dana's Salon" });
    await makeOpenBusiness({ name: "Somebody else's" });

    const res = await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
      callId: crypto.randomUUID(),
      roomName: "room-1",
      dialledNumber: number,
      callerPhone: CALLER,
    });

    expect(await res.json()).toMatchObject({
      business: { id: business.id, name: "Dana's Salon", takesBookings: true },
      services: [{ name: "Colour" }],
      caller: { phone: CALLER, name: null },
    });
  });

  it("gives the agent the owner's own choices with their keys, and LiveKit for the rest", async () => {
    const { business, number } = await makeOpenBusiness();
    await makeProviderKey(business.id, "deepgram", "the-whole-key", {
      speechToTextProvider: "deepgram",
      speechToTextModel: "nova-2-general",
    });
    await makeProviderKey(business.id, "openrouter", "another-key", {
      languageModelProvider: "openrouter",
      languageModel: "openai/gpt-6-luna",
    });

    const { models } = await openCall(number);

    expect(models).toMatchObject({
      // Deepgram refuses the whole call when an older model is sent names.
      speechToText: {
        provider: "deepgram",
        model: "nova-2-general",
        key: "the-whole-key",
        learnsNames: false,
      },
      // Without it this model books what nobody agreed to, and hangs up on callers.
      languageModel: { provider: "openrouter", key: "another-key", reasoning: "low" },
      textToSpeech: { provider: null, key: null, voice: expect.any(String) },
    });
  });

  it("does not claim to record when the server has nowhere to keep audio", async () => {
    const { number } = await makeOpenBusiness({ recordCalls: true });

    const { callId, greeting } = await openCall(number);

    expect(greeting).toContain("AI");
    expect(greeting).not.toContain("recorded");
    expect((await rowOf(callId))?.disclosureVersion).toBe("2026-08-norec-v1");
  });

  /** Some carriers show the number that forwards the call, which every forwarded caller would share. */
  it("keeps no caller for a withheld number, or one that is the business's own", async () => {
    const { number } = await makeOpenBusiness({}, { forwardedFrom: CALLER });

    for (const shown of [null, number, CALLER]) {
      const { callId } = await openCall(number, shown);
      expect(await rowOf(callId)).toMatchObject({ callerId: null, callerPhone: null });
    }

    expect(await db.select().from(callers)).toEqual([]);
    expect(await db.select().from(phoneNumbers)).toMatchObject([
      { lastCallAt: expect.any(Date) },
    ]);
  });

  it("keeps the owner's own test, and leaves it out of the figures", async () => {
    const { ownerId, cookie } = await signUpOwner();
    const { business, service } = await makeOpenBusiness({ ownerId });
    const callId = crypto.randomUUID();
    const res = await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
      callId,
      roomName: "test-room",
      testBusinessId: business.id,
    });
    expect(res.status).toBe(200);
    await makeAppointment(business.id, { callId, serviceId: service.id });

    expect(await rowOf(callId)).toMatchObject({ isTest: true, callerPhone: null });
    const figures = await send("GET", "/api/admin/metrics", undefined, cookie);
    expect(await figures.json()).toMatchObject({ totalCalls: 0, confirmedBookings: 0 });
  });

  it("refuses a number nobody has", async () => {
    const res = await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
      callId: crypto.randomUUID(),
      roomName: "room-1",
      dialledNumber: "+14155550199",
      callerPhone: null,
    });
    expect(res.status).toBe(404);
  });
});

describe("during a call", () => {
  /** A number is easy to fake, so the caller also has to know the day. */
  it("reads out only this caller's bookings, with this business, on the day they name", async () => {
    const { business, number } = await makeOpenBusiness();
    const other = await makeOpenBusiness();
    // Eight in the evening in New York on the 7th, which is the 8th in UTC.
    const evening = new Date("2099-10-08T00:00:00Z");
    const mine = { callerPhone: CALLER, serviceName: "Mine", startTime: evening };
    await makeAppointment(business.id, mine);
    await makeAppointment(business.id, { ...mine, callerPhone: "+14155550177" });
    await makeAppointment(other.business.id, mine);

    const { send } = await openCall(number);
    const on = async (date: string) =>
      (await send("GET", `/appointments?date=${date}`)).json();

    expect(await on("2099-10-07")).toMatchObject([{ service: "Mine" }]);
    expect(await on("2099-10-08")).toEqual([]);
  });

  it("cannot cancel or move another caller's booking", async () => {
    const { business, service, number } = await makeOpenBusiness();
    const theirs = await makeAppointment(business.id);
    const { send } = await openCall(number, null);

    const cancelled = await send("POST", `/appointments/${theirs.id}/cancel`);
    const moved = await send("PUT", `/appointments/${theirs.id}/time`, {
      serviceId: service.id,
      start: "2099-10-08T14:00:00.000Z",
    });

    expect(await cancelled.json()).toEqual({ cancelled: false });
    expect(await moved.json()).toEqual({ status: "unknown" });
  });

  it("cannot book another business's service", async () => {
    const { number } = await makeOpenBusiness();
    const theirs = await makeService((await makeOpenBusiness()).business.id);
    const { send } = await openCall(number);
    const booked = await send("POST", "/appointments", {
      id: crypto.randomUUID(),
      serviceId: theirs.id,
      start: "2026-10-08T14:00:00.000Z",
      callerName: null,
    });
    expect(booked.status).toBe(404);
  });

  it("writes a question down once, however many times the agent sends it", async () => {
    const { number } = await makeOpenBusiness();
    const { callId, send } = await openCall(number);
    const ask = (question: string) =>
      send("POST", "/questions", {
        question,
        callerName: "Dana",
      });

    // Together, since the agent can call one tool twice in a turn.
    const sent = await Promise.all([ask("Do you take cats?"), ask("DO YOU TAKE CATS?")]);

    expect(sent.map((res) => res.status)).toEqual([204, 204]);
    expect(await db.select().from(questions)).toMatchObject([
      { callId, callerName: "Dana", callerPhone: CALLER, resolvedAt: null },
    ]);
  });

  it("remembers a name given with a question for the next call", async () => {
    const { number } = await makeOpenBusiness();
    const { send } = await openCall(number);
    await send("POST", "/questions", {
      question: "Do you take cats?",
      callerName: " Dana ",
    });
    expect(await db.select().from(callers)).toMatchObject([{ name: "Dana" }]);
  });
});
