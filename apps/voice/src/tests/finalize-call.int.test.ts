import { describe, it, expect } from "vitest";
import { getCallById } from "@receptionist/core/repositories/calls.ts";
import { makeAgent, makeCall } from "@receptionist/core/tests/factories.ts";
import { finalizeCall } from "../session/finalize-call.ts";

const TRANSCRIPT = [
  { role: "assistant" as const, text: "Thanks for calling, how can I help?" },
  { role: "user" as const, text: "Is there parking?" },
];

describe("finalizeCall", () => {
  it("has the transcript saved by the time the summary is asked for", async () => {
    const agent = await makeAgent();
    const call = await makeCall(agent.id);
    let savedBeforeSummary: unknown;

    await finalizeCall(
      agent.id,
      call.id,
      { outcome: "answered", transcript: TRANSCRIPT, recordingKey: null },
      async () => {
        savedBeforeSummary = await getCallById(call.id, agent.id);
        return "Asked about parking.";
      },
    );

    expect(savedBeforeSummary).toMatchObject({
      outcome: "answered",
      transcript: TRANSCRIPT,
      summary: null,
    });
    expect((await getCallById(call.id, agent.id))?.summary).toBe("Asked about parking.");
  });

  it("keeps the call when the summary fails", async () => {
    const agent = await makeAgent();
    const call = await makeCall(agent.id);

    await finalizeCall(
      agent.id,
      call.id,
      { outcome: "booked", transcript: TRANSCRIPT, recordingKey: null },
      () => Promise.reject(new Error("model unavailable")),
    );

    expect(await getCallById(call.id, agent.id)).toMatchObject({
      outcome: "booked",
      transcript: TRANSCRIPT,
    });
  });
});
