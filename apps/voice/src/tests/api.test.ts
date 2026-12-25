import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openCall } from "../api.ts";

const TEST_CALL = {
  callId: "22222222-2222-4222-8222-222222222222",
  roomName: "test-room",
  testBusinessId: "11111111-1111-4111-8111-111111111111",
};

const refused = () => {
  throw new TypeError("fetch failed");
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Answers each request with the next of these, and the last one from then on. */
async function openWith(...answers: (() => Response)[]) {
  const send = vi.fn(async () => (answers.length > 1 ? answers.shift()! : answers[0]!)());
  vi.stubGlobal("fetch", send);
  const outcome = openCall(TEST_CALL).then(
    () => "opened",
    () => "failed",
  );
  await vi.runAllTimersAsync();
  return { outcome: await outcome, sent: send.mock.calls.length };
}

describe("a request to the API", () => {
  it("is sent again while the API restarts", async () => {
    const opened = () => Response.json({ pass: "a-pass" });
    const restarting = () => new Response(null, { status: 502 });
    expect(await openWith(refused, restarting, opened)).toEqual({
      outcome: "opened",
      sent: 3,
    });
  });

  it("gives up in the end, so the caller is told", async () => {
    expect(await openWith(refused)).toEqual({ outcome: "failed", sent: 4 });
  });

  /** The transcript exists nowhere else, so giving up as early as during a call loses it. */
  it("keeps being sent for minutes once the call is over", async () => {
    let away = false;
    const send = vi.fn(async () =>
      away ? refused() : Response.json({ pass: "a-pass" }),
    );
    vi.stubGlobal("fetch", send);
    const { apiAfterCall } = await openCall(TEST_CALL);

    away = true;
    const saved = apiAfterCall.end.$post({
      json: { outcome: "answered", transcript: [] },
    });
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    away = false;
    await vi.runAllTimersAsync();

    expect((await saved).status).toBe(200);
  });

  it("is not sent again once the API has refused it", async () => {
    const refusal = () => Response.json({ detail: "No." }, { status: 404 });
    expect(await openWith(refusal)).toEqual({ outcome: "failed", sent: 1 });
  });
});
