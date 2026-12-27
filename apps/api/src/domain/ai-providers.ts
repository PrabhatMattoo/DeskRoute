import type { AiProvider } from "../db/schema.ts";

export const AI_PROVIDER_NAMES: Record<AiProvider, string> = {
  deepgram: "Deepgram",
  elevenlabs: "ElevenLabs",
  cartesia: "Cartesia",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  openrouter: "OpenRouter",
};

/** What the agent needs somebody for. One provider does each. */
export const AI_JOBS = ["speech-to-text", "text-to-speech", "language-model"] as const;

export type AiJob = (typeof AI_JOBS)[number];

export const PROVIDERS_FOR: Record<AiJob, readonly AiProvider[]> = {
  "speech-to-text": ["deepgram", "elevenlabs"],
  "text-to-speech": ["deepgram", "elevenlabs", "cartesia"],
  "language-model": ["openai", "anthropic", "google", "openrouter"],
};

/** What a caller of the agent hears, or is heard with, when the owner has not chosen. Tested ones come first in every list. */
export const SUGGESTED: Partial<
  Record<AiProvider, { models?: readonly string[]; voices?: readonly string[] }>
> = {
  deepgram: {
    models: ["nova-3-general", "flux-general-en", "flux", "aura-2"],
    voices: [
      "flux-sienna-en",
      "flux-jordan-en",
      "flux-jess-en",
      "flux-heather-en",
      "flux-cole-en",
      "aura-2-helena-en",
    ],
  },
  elevenlabs: {
    models: ["scribe_v2_realtime", "eleven_v4_turbo", "eleven_flash_v2_5"],
    // Sarah, Jessica and Eric.
    voices: ["EXAVITQu4vr4xnSDxMaL", "cgSgspJ2msm6clMCkdW9", "cjVigY5qzO86Huf0OWal"],
  },
  cartesia: {
    models: ["sonic-3.6"],
    // Jacqueline, Skylar and Daniel.
    voices: [
      "9626c31c-bec5-4cca-baa8-f8ba9e84c8bc",
      "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4",
      "47c38ca4-5f35-497b-b1a3-415245fb35e1",
    ],
  },
  openai: { models: ["gpt-6-luna"] },
  openrouter: { models: ["google/gemma-4-31b-it", "openai/gpt-6-luna"] },
};

const LEARNS_NAMES = {
  deepgram: /^(nova-3|flux)/,
  livekit: /^(assemblyai|deepgram\/(nova-3|flux)|speechmatics)/,
};

/** Whether speech to text can be sent the business's own names. An older Deepgram model hears nothing at all if it is. */
export function learnsNames(provider: AiProvider | null, model: string): boolean {
  if (provider === "elevenlabs") return true;
  return LEARNS_NAMES[provider === "deepgram" ? "deepgram" : "livekit"].test(model);
}

/** OpenAI's models think at length unless told not to, and with no thinking at all they book without asking. */
export function reasoningFor(model: string): "low" | null {
  const isThinking = /^(openai\/)?(gpt-[5-9]|o\d)/.test(model);
  return isThinking && !/chat|pro/.test(model) ? "low" : null;
}
