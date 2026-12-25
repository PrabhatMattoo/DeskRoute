import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenedCall } from "../api.ts";
import { buildSystemPrompt } from "../receptionist/prompt.ts";
import { createAgentTools } from "../receptionist/tools.ts";
import { startCall } from "../receptionist/call.ts";
import { makeOpenedCall } from "./helpers/fixtures.ts";

const { business } = makeOpenedCall();

const promptFor = (
  change: Partial<OpenedCall["business"]> = {},
  overrides: Partial<OpenedCall> = {},
) =>
  buildSystemPrompt(
    makeOpenedCall({ business: { ...business, ...change }, ...overrides }),
  );

/** 02:30 UTC on Wednesday the 19th is still Tuesday the 18th in New York. */
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-08-19T02:30:00Z") });
});
afterEach(() => void vi.useRealTimers());

describe("the dates the agent is given", () => {
  it("are the business's own, not the server's", () => {
    expect(promptFor()).toContain("It is Tuesday 2026-08-18, 22:30 in America/New_York");
    expect(promptFor({ timezone: "Asia/Kolkata" })).toContain(
      "It is Wednesday 2026-08-19",
    );
  });

  it("name each of the next seven days, so the model works none out", () => {
    const prompt = promptFor();
    expect(prompt).toContain("- tomorrow: Wednesday 2026-08-19");
    expect(prompt).toContain("- Tuesday: Tuesday 2026-08-25");
  });
});

describe("opening hours", () => {
  const hoursWith = (hours: Partial<OpenedCall["business"]["hours"]>) =>
    promptFor({ hours: { ...business.hours, ...hours } });

  it("are written as they are said, with a lunch closure as two periods", () => {
    const mon = [
      { start: "09:00", end: "13:00" },
      { start: "14:00", end: "18:00" },
    ];
    const prompt = hoursWith({ weekly: { ...business.hours.weekly, mon } });
    expect(prompt).toContain("Monday: 9:00 AM to 1:00 PM, and 2:00 PM to 6:00 PM");
    expect(prompt).toContain("Sunday: Closed");
  });

  it("name a holiday in the coming week, and leave out one further away", () => {
    const prompt = hoursWith({
      exceptions: [
        { date: "2026-08-20", intervals: [], label: "Staff training" },
        { date: "2026-12-25", intervals: [], label: "Christmas Day" },
      ],
    });
    expect(prompt).toContain("2026-08-20 (Staff training): Closed");
    expect(prompt).not.toContain("Christmas Day");
  });
});

describe("the caller", () => {
  it("comes last, so everything above is the same on every call and can be cached", () => {
    const above = (phone: string) => {
      const prompt = promptFor({}, { caller: { phone, name: null } });
      return prompt.slice(0, prompt.indexOf(phone));
    };
    expect(above("+14155550101")).toBe(above("+14155550102"));
    expect(above("+14155550101")).toContain("## Opening hours");
  });

  it("is said to be withheld, and never written as null", () => {
    const prompt = promptFor({}, { caller: { phone: null, name: null } });
    expect(prompt).toContain("number is withheld");
    expect(prompt).not.toContain("null");
  });

  it("is greeted by a name on file", () => {
    const caller = { phone: "+14155550101", name: "Dana" };
    expect(promptFor({}, { caller })).toContain("Dana, who has called before");
  });
});

it("says when nothing can be booked, and why", () => {
  expect(promptFor()).toContain("Appointments can be booked");
  expect(promptFor({ takesBookings: false })).toContain("no calendar connected");
  expect(promptFor({}, { services: [] })).toContain("lists no services");
});

/** When to use a tool is on the tool, where the model reads it as it chooses. */
it("never names a tool", () => {
  const opened = makeOpenedCall({
    knowledge: [{ question: "Parking?", answer: "Yes." }],
  });
  const prompt = buildSystemPrompt(opened);
  const tools = Object.keys(
    createAgentTools(startCall({ opened } as never, {} as never)),
  );

  expect(prompt).toContain("Q: Parking?\nA: Yes.");
  expect(tools.filter((name) => prompt.includes(name))).toEqual([]);
});
