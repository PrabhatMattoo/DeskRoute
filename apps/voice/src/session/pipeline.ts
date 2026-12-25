import type { llm, voice } from "@livekit/agents";
import { inference } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import { TelephonyBackgroundVoiceCancellation } from "@livekit/noise-cancellation-node";
import { env } from "../env.ts";

/** Biases its transcription on what the agent just said, which fixes misheard names. */
const STT_MODEL = "assemblyai/assemblyai-stt-3-7-realtime-agent" as const;
const TTS_MODEL = "cartesia/sonic-3.6" as const;
const TTS_VOICE = "9626c31c-bec5-4cca-baa8-f8ba9e84c8bc";

export type SessionConfigInput = {
  /** Browser test session from the dashboard, rather than a real SIP call. */
  isTest: boolean;
  /** Biased into STT: a misheard service name derails a booking. */
  keyterms?: string[];
};

export type SessionConfig = {
  sessionOptions: voice.AgentSessionOptions;
  inputOptions: Partial<voice.RoomInputOptions>;
};

/**
 * LiveKit Inference shares the gateway with STT and TTS, saving a hop on the
 * call path. OpenRouter widens model choice and needs credits on the account.
 */
export function buildLLM(): llm.LLM {
  if (env.LLM_PROVIDER === "openrouter") {
    return new openai.LLM({
      model: env.LLM_MODEL,
      baseURL: env.OPENROUTER_BASE_URL,
      apiKey: env.OPENROUTER_API_KEY,
    });
  }
  return new inference.LLM({ model: env.LLM_MODEL });
}

/** Business and service names, de-duplicated, for STT to listen for. */
export function buildKeyterms(businessName: string, serviceNames: string[]): string[] {
  return [
    ...new Set([businessName, ...serviceNames].map((t) => t?.trim()).filter(Boolean)),
  ];
}

/** Pure, so the pipeline is assertable without booting a worker. */
export function buildSessionConfig({
  isTest,
  keyterms = [],
}: SessionConfigInput): SessionConfig {
  const sessionOptions: voice.AgentSessionOptions = {
    stt: new inference.STT({ model: STT_MODEL, language: "en" }),
    llm: buildLLM(),
    tts: new inference.TTS({ model: TTS_MODEL, voice: TTS_VOICE }),
    // One keyterm set, applied to whichever STT accepts a term list.
    keytermsOptions: { keyterms },
    // Warmth and pace, and none of the "um" or laughter that would sound odd at a front desk.
    expressive: { speechSteering: { disfluencies: false, nonverbalSounds: false } },
    turnHandling: {
      // Left undefined on purpose: that provisions the audio TurnDetector and
      // drops the endpointing floor to 300/2500ms. Setting anything forfeits both.
      turnDetection: undefined,
      // Preemptive generation is the latency win and a discarded guess costs
      // only tokens. preemptiveTts turns that guess into audio already in flight.
      preemptiveGeneration: { preemptiveTts: false },
      interruption: {
        // LiveKit chooses this by itself only in development and on its own cloud.
        mode: "adaptive",
        // Keeps what a caller says over the greeting, or while a booking is being made.
        discardAudioIfUninterruptible: false,
      },
    },
  };

  return {
    sessionOptions,
    inputOptions: {
      // Without it the agent leaves and the caller stays on a silent line.
      deleteRoomOnClose: true,
      ...(!isTest && { noiseCancellation: TelephonyBackgroundVoiceCancellation() }),
    },
  };
}
