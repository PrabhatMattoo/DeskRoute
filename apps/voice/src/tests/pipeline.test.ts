import { initializeLogger } from "@livekit/agents";
import { describe, expect, it, vi } from "vitest";
import { buildInputOptions, buildSessionOptions } from "../session/pipeline.ts";
import { makeOpenedCall } from "./helpers/fixtures.ts";

// The SDK's models refuse to be made without its logger.
initializeLogger({ pretty: false, level: "warn" });

it("cleans up phone audio and leaves a laptop's microphone alone", () => {
  expect(buildInputOptions(false).noiseCancellation).toBeDefined();
  expect(buildInputOptions(true).noiseCancellation).toBeUndefined();
});

/** The cloud refuses such a server, but only once a caller's sound has been sent to it. */
it("asks nothing of LiveKit's cloud on a server of your own", async () => {
  vi.stubEnv("LIVEKIT_URL", "ws://livekit:7880");
  vi.resetModules();
  const own = await import("../session/pipeline.ts");
  vi.unstubAllEnvs();

  expect(own.buildInputOptions(false).noiseCancellation).toBeUndefined();
  const { turnHandling } = own.buildSessionOptions(makeOpenedCall().models, []);
  expect(turnHandling?.interruption?.mode).toBe("vad");
});

describe("the names speech to text listens for", () => {
  const { models } = makeOpenedCall();
  const sent = (speechToText: Partial<typeof models.speechToText>, names: string[]) =>
    buildSessionOptions(
      { ...models, speechToText: { ...models.speechToText, ...speechToText } },
      names,
    ).keytermsOptions?.keyterms;

  it("are never sent to a model that refuses the call over them", () => {
    const nova2 = {
      provider: "deepgram",
      key: "a-key",
      model: "nova-2-general",
    } as const;
    expect(sent({ ...nova2, learnsNames: false }, ["Ardith Hair"])).toEqual([]);
  });

  it("stay within what ElevenLabs takes", () => {
    const scribe = {
      provider: "elevenlabs",
      key: "a-key",
      model: "scribe_v2_realtime",
    } as const;
    const names = Array.from({ length: 60 }, (_, i) => `Service ${i}`);
    expect(sent(scribe, ["Brazilian keratin treatment", ...names])).toEqual(
      names.slice(0, 50),
    );
  });
});
