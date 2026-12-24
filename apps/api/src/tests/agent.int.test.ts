import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { callers, calls, escalations } from "../db/schema.ts";
import { makeAppointment, makeService } from "./helpers/factories.ts";
import {
  AGENT_API_KEY,
  CALLER,
  makeOpenBusiness,
  openCall,
  sendAsAgent,
} from "./helpers/calls.ts";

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

  it("does not claim to record when the server has nowhere to keep audio", async () => {
    const { number } = await makeOpenBusiness({ recordCalls: true });

    const { callId, greeting } = await openCall(number);

    expect(greeting).toContain("AI");
    expect(greeting).not.toContain("recorded");
    expect((await rowOf(callId))?.disclosureVersion).toBe("2026-08-norec-v1");
  });

  it("keeps no caller for a withheld number", async () => {
    const { number } = await makeOpenBusiness();

    const { callId, send } = await openCall(number, null);

    expect(await db.select().from(callers)).toEqual([]);
    expect(await rowOf(callId)).toMatchObject({ callerId: null, callerPhone: null });
    expect(await (await send("GET", "/appointments")).json()).toEqual([]);
  });

  it("writes no call for a test in the browser", async () => {
    const { business } = await makeOpenBusiness();
    const res = await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
      testBusinessId: business.id,
    });
    expect(res.status).toBe(200);
    expect(await db.select().from(calls)).toEqual([]);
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
  it("reads out only this caller's bookings with this business", async () => {
    const { business, number } = await makeOpenBusiness();
    const other = await makeOpenBusiness();
    await makeAppointment(business.id, { callerPhone: CALLER, serviceName: "Mine" });
    await makeAppointment(business.id, { serviceName: "Another caller's" });
    await makeAppointment(other.business.id, { callerPhone: CALLER });

    const { send } = await openCall(number);

    expect(await (await send("GET", "/appointments")).json()).toMatchObject([
      { service: "Mine" },
    ]);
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
    expect(await db.select().from(escalations)).toMatchObject([
      { callId, callerName: "Dana", callerPhone: CALLER, status: "pending" },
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
