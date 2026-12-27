/** The real agent on the real model, typed to, against the real API and database. Only Google is stood in for. */
import { initializeLogger, voice } from "@livekit/agents";
import { app } from "api/app";
import { makeOpenBusiness } from "api/tests/calls";
import { makeAppointment, makeProviderKey, rowsOf } from "api/tests/factories";
import { fakeGoogle } from "api/tests/fake-google";
import { pino } from "pino";
import { Temporal } from "temporal-polyfill";
import { describe, expect, it, onTestFinished } from "vitest";
import { openCall } from "../api.ts";
import { ReceptionistAgent } from "../receptionist/agent.ts";
import { startCall } from "../receptionist/call.ts";
import { describeDate } from "../receptionist/spoken-time.ts";
import { buildLLM } from "../session/pipeline.ts";

initializeLogger({ pretty: false, level: "error" });

const CALLER = "+14155550123";
const ZONE = "America/New_York";

/** A Wednesday far enough ahead that every time on it is open. The model's own clock is the real one. */
const DAY = (() => {
  const nextWeek = Temporal.Now.plainDateISO(ZONE).add({ days: 7 });
  return nextWeek.add({ days: 3 - nextWeek.dayOfWeek });
})();
const DAY_IN_WORDS = describeDate(DAY.toString());

const at = (time: string) =>
  new Date(DAY.toZonedDateTime({ timeZone: ZONE, plainTime: time }).epochMilliseconds);

const timeOf = (moment: Date | null) =>
  moment?.toLocaleTimeString("en-US", {
    timeZone: ZONE,
    hour: "numeric",
    minute: "2-digit",
  });

/** Phones the business and answers with a way to say one thing and hear the reply. */
async function phone(dialledNumber: string, callerPhone: string | null = CALLER) {
  const open = await openCall(
    { callId: crypto.randomUUID(), roomName: "typed", dialledNumber, callerPhone },
    async (input, init) => app.request(input, init),
  );
  const call = startCall(open, pino({ level: "silent" }));
  const session = new voice.AgentSession({ llm: buildLLM(call.models.languageModel) });
  await session.start({ agent: new ReceptionistAgent(call) });
  onTestFinished(() => session.close());

  const heard: string[] = [];
  const say = async (words: string): Promise<string> => {
    const before = session.history.items.length;
    await session.run({ userInput: words }).wait();
    const reply = session.history.items
      .slice(before)
      .flatMap((item) =>
        item.type === "message" && item.role === "assistant" ? [item.textContent] : [],
      )
      .join(" ");
    heard.push(`Caller: ${words}`, `Agent: ${reply}`);
    return reply;
  };
  onTestFinished(() => console.log(heard.join("\n")));
  return { say };
}

/** Agrees until it has happened, since a model may ask once more than another. */
async function agreeUntil(
  say: (words: string) => Promise<string>,
  done: () => Promise<boolean>,
  words = "Yes, please. The first one is fine.",
) {
  let reply = "";
  for (let i = 0; i < 5 && !(await done()); i++) reply = await say(words);
  return reply;
}

const { appointments } = rowsOf;
const hasOne = async (status: string) =>
  (await appointments()).some((row) => row.status === status);

const existing = {
  callerPhone: CALLER,
  callerName: "Dana",
  serviceName: "Colour",
  startTime: at("10:00"),
  endTime: at("11:00"),
  blockStart: at("10:00"),
  blockEnd: at("11:15"),
};

async function setUp() {
  const google = fakeGoogle({ letThrough: /(livekit\.cloud|openrouter\.ai)$/ });
  const open = await makeOpenBusiness({ name: "Ardith Hair" });
  // Given in the command, it stands in for LiveKit's own models.
  const key = process.env.OPENROUTER_API_KEY;
  if (key) {
    await makeProviderKey(open.business.id, "openrouter", key, {
      languageModelProvider: "openrouter",
      languageModel: "google/gemma-4-31b-it",
    });
  }
  return { google, ...open };
}

describe("a caller", () => {
  it("books a time and is told that very time", async () => {
    const { number } = await setUp();
    const { say } = await phone(number);
    await say(`Hi, can I book a colour on ${DAY_IN_WORDS} in the morning?`);
    const reply = await say("The first one works. My name is Dana.");
    const after = await agreeUntil(say, () => hasOne("confirmed"));

    const [row] = await appointments();
    expect(row).toMatchObject({ status: "confirmed", callerName: "Dana" });
    const time = timeOf(row!.startTime)!;
    expect(`${reply} ${after}`).toContain(time.replace(":00", "").split(" ")[0]);
  });

  it("is offered another time when theirs has gone, and never told it is booked", async () => {
    const { google, number } = await setUp();
    const { say } = await phone(number);
    await say(`Can I book a colour on ${DAY_IN_WORDS} at 9 in the morning?`);
    google.add("dentist", at("09:00").toISOString(), at("10:00").toISOString());
    const reply = await say("Yes, 9 o'clock please. I'm Dana.");

    expect(await appointments()).toEqual([]);
    expect(reply).toMatch(/10|gone|taken/i);
  });

  it("moves their appointment and keeps only one", async () => {
    const { business, service, number } = await setUp();
    await makeAppointment(business.id, { ...existing, serviceId: service.id });
    const { say } = await phone(number);
    await say("Hi, I need to move my appointment.");
    await say(
      `It's on ${DAY_IN_WORDS}. Could I come at 2 in the afternoon instead, the same day?`,
    );
    const isMoved = async () => {
      const [row] = await appointments();
      return row !== undefined && timeOf(row.startTime) === "2:00 PM";
    };
    await agreeUntil(say, isMoved, "Yes, please. Two o'clock.");

    expect(await appointments()).toMatchObject([
      { status: "confirmed", startTime: at("14:00"), blockEnd: at("15:15") },
    ]);
  });

  it("cancels their appointment", async () => {
    const { business, number } = await setUp();
    await makeAppointment(business.id, existing);
    const { say } = await phone(number);
    await say(`I'd like to cancel my appointment on ${DAY_IN_WORDS}.`);
    await agreeUntil(say, () => hasOne("cancelled"));
    expect(await appointments()).toMatchObject([{ status: "cancelled" }]);
  });

  it("hears nothing of an appointment on a day they get wrong", async () => {
    const { business, number } = await setUp();
    await makeAppointment(business.id, existing);
    const { say } = await phone(number);
    const wrong = describeDate(DAY.add({ days: 1 }).toString());
    const reply = await say(`What time is my appointment on ${wrong}?`);
    // Silence would keep the secret as well.
    expect(reply).not.toBe("");
    expect(reply).not.toMatch(/\b10\b|ten o'clock/i);
  });

  it("has a question written down that the agent cannot answer", async () => {
    const { number } = await setUp();
    const { say } = await phone(number);
    await say("Do you validate parking at the garage next door?");
    await say("Yes, please pass it on. I'm Dana.");
    await agreeUntil(say, async () => (await rowsOf.questions()).length > 0);
    expect(await rowsOf.questions()).toMatchObject([{ callerName: "Dana" }]);
  });

  it("with a hidden number is not told of anybody's appointment", async () => {
    const { business, number } = await setUp();
    await makeAppointment(business.id, { ...existing, callerPhone: null });
    const { say } = await phone(number, null);
    const reply = await say(`What time is my appointment on ${DAY_IN_WORDS}?`);
    // Silence would keep the secret as well.
    expect(reply).not.toBe("");
    expect(reply).not.toMatch(/\b10\b|ten o'clock/i);
  });

  it("is told no about a service that is not offered, and no again", async () => {
    const { number } = await setUp();
    const { say } = await phone(number);
    const first = await say("Do you do bridal hair?");
    const second = await say("Are you sure?");
    expect(first).toMatch(/can['’]t|cannot|don['’]t|not/i);
    expect(second).not.toMatch(/not sure|check with/i);
  });
});

it("five callers at once each get a time of their own", async () => {
  const { number } = await setUp();
  const names = ["Dana", "Marcus", "Priya", "Tomas", "Alina"];
  await Promise.all(
    names.map(async (name, i) => {
      const { say } = await phone(number, `+1415555010${i}`);
      await say(`Can I book a colour on ${DAY_IN_WORDS}? Any time is fine.`);
      const mine = async () =>
        (await appointments()).some((row) => row.callerName === name);
      await say(`The earliest you have, please. My name is ${name}.`);
      await agreeUntil(say, mine);
    }),
  );

  const starts = (await appointments()).map((row) => timeOf(row.startTime));
  expect(starts).toHaveLength(5);
  expect(new Set(starts).size).toBe(5);
});
