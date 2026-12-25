import { EventEmitter } from "node:events";
import { voice } from "@livekit/agents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hangUpOnSilence } from "../session/silence.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const { AgentStateChanged, UserInputTranscribed, UserStateChanged } =
  voice.AgentSessionEventTypes;

/** Only what this reads of a LiveKit session, which needs a room and models of its own. */
function listen() {
  const events = new EventEmitter();
  const agentIs = (newState: string) => events.emit(AgentStateChanged, { newState });
  const say = vi.fn(() => {
    agentIs("speaking");
    agentIs("listening");
  });
  const session = Object.assign(events, { say, shutdown: vi.fn() });
  // The rest of a session is never reached.
  hangUpOnSilence(session as unknown as voice.AgentSession);
  agentIs("listening");
  return {
    session,
    agentIs,
    hears: (transcript: string) => events.emit(UserInputTranscribed, { transcript }),
    makesNoise: () => {
      events.emit(UserStateChanged, { newState: "speaking" });
      events.emit(UserStateChanged, { newState: "listening" });
      events.emit(UserInputTranscribed, { transcript: " " });
    },
  };
}

describe("a caller who says nothing", () => {
  it("is asked twice and then hung up on, however noisy the line is", async () => {
    const { session, makesNoise } = listen();
    for (let second = 0; second < 34; second++) {
      await vi.advanceTimersByTimeAsync(1_000);
      makesNoise();
    }
    expect(session.say).toHaveBeenCalledTimes(2);
    expect(session.shutdown).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(session.shutdown).toHaveBeenCalledWith({ drain: true });
  });

  it("stays on the line once they speak, and is asked twice again the next time", async () => {
    const { session, hears } = listen();
    await vi.advanceTimersByTimeAsync(26_000);
    expect(session.say).toHaveBeenCalledTimes(2);

    hears("Sorry, one moment");
    await vi.advanceTimersByTimeAsync(34_000);
    expect(session.say).toHaveBeenCalledTimes(4);
    expect(session.shutdown).not.toHaveBeenCalled();
  });

  it("is not asked while the agent is busy looking something up", async () => {
    const { session, agentIs } = listen();
    agentIs("thinking");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.say).not.toHaveBeenCalled();
  });
});
