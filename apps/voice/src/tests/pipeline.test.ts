import { inference, initializeLogger } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSessionConfig } from "../session/pipeline.ts";

// The SDK's models refuse to be made without its logger.
initializeLogger({ pretty: false, level: "warn" });

const vad = {} as never;

describe("buildSessionConfig", () => {
  it("leaves turn detection to LiveKit, and never speaks a guess", () => {
    const { turnHandling } = buildSessionConfig({ isTest: false, vad }).sessionOptions;
    // Setting any detector here loses the audio one and its shorter waits.
    expect(turnHandling?.turnDetection).toBeUndefined();
    expect(turnHandling?.preemptiveGeneration).toEqual({ preemptiveTts: false });
  });

  it("cleans up phone audio and leaves a laptop's microphone alone", () => {
    const cancellation = (isTest: boolean) =>
      buildSessionConfig({ isTest, vad }).inputOptions.noiseCancellation;
    expect(cancellation(false)).toBeDefined();
    expect(cancellation(true)).toBeUndefined();
  });
});

describe("buildLLM", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["livekit", inference.LLM],
    ["openrouter", openai.LLM],
  ])("goes to %s when LLM_PROVIDER says so", async (provider, client) => {
    vi.stubEnv("LLM_PROVIDER", provider);
    vi.resetModules();
    const { buildLLM } = await import("../session/pipeline.ts");
    expect(buildLLM("anthropic/claude-haiku-4.5")).toBeInstanceOf(client);
  });
});
