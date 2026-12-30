import type { llm, stt, tts, voice } from "@livekit/agents";
import { inference, isCloud } from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";
import * as cartesia from "@livekit/agents-plugin-cartesia";
import * as deepgram from "@livekit/agents-plugin-deepgram";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as google from "@livekit/agents-plugin-google";
import * as openai from "@livekit/agents-plugin-openai";
import type { OpenedCall } from "../api.ts";
import { env } from "../env.ts";

type Models = OpenedCall["models"];

const isOnLiveKitCloud = isCloud(new URL(env.LIVEKIT_URL));

/** Cleans up phone audio on LiveKit's cloud alone. Loaded anywhere else, it still asks that cloud on every call. */
const noiseRemoval = isOnLiveKitCloud
  ? await import("@livekit/noise-cancellation-node")
  : null;

/** ElevenLabs refuses more names than this, and any longer one. */
const MAX_ELEVENLABS_NAMES = 50;
const MAX_ELEVENLABS_NAME_LENGTH = 20;

/** Far above any reply or summary. Without it OpenRouter sets credit aside for the longest answer the model could give. */
const MAX_REPLY_TOKENS = 2_000;

const cannot = (provider: string, job: string) =>
  new Error(`${provider} has no ${job} in the agent`);

/** What speech to text is told to listen for. Older Deepgram models hear nothing at all if they are sent any. */
function namesFor(
  { provider, learnsNames }: Models["speechToText"],
  names: string[],
): string[] {
  if (!learnsNames) return [];
  if (provider !== "elevenlabs") return names;
  return names
    .filter(({ length }) => length <= MAX_ELEVENLABS_NAME_LENGTH)
    .slice(0, MAX_ELEVENLABS_NAMES);
}

function buildSTT(
  { provider, model, key }: Models["speechToText"],
  names: string[],
): stt.STT {
  if (!key) return new inference.STT({ model, language: "en" });
  switch (provider) {
    case "deepgram":
      // Without `mipOptOut` Deepgram trains on what callers say.
      return model.startsWith("flux")
        ? new deepgram.STTv2({ apiKey: key, model, mipOptOut: true })
        : new deepgram.STT({ apiKey: key, model, language: "en", mipOptOut: true });
    case "elevenlabs":
      return new elevenlabs.STT({
        apiKey: key,
        model,
        languageCode: "en",
        // LiveKit's own list of names never reaches this plugin.
        keyterms: names,
      });
    default:
      throw cannot(String(provider), "speech to text");
  }
}

function buildTTS({ provider, model, voice, key }: Models["textToSpeech"]): tts.TTS {
  if (!voice) throw new Error(`no voice is chosen for ${model}`);
  if (!key) return new inference.TTS({ model, voice });
  switch (provider) {
    case "deepgram":
      // Each of its voices is a model of its own.
      return model === "flux"
        ? new deepgram.TTSv2({ apiKey: key, model: voice, mipOptOut: true })
        : new deepgram.TTS({ apiKey: key, model: voice, mipOptOut: true });
    case "elevenlabs":
      return new elevenlabs.TTS({ apiKey: key, model, voiceId: voice });
    case "cartesia":
      return new cartesia.TTS({ apiKey: key, model, voice });
    default:
      throw cannot(String(provider), "text to speech");
  }
}

/** The only place a language model is made, for the conversation and for its summary. */
export function buildLLM({
  provider,
  model,
  key,
  reasoning,
}: Models["languageModel"]): llm.LLM {
  if (!key) {
    return new inference.LLM({
      model,
      ...(reasoning && { modelOptions: { reasoning_effort: reasoning } }),
    });
  }
  switch (provider) {
    case "openrouter":
      return new openai.LLM({
        apiKey: key,
        model,
        baseURL: "https://openrouter.ai/api/v1",
        maxCompletionTokens: MAX_REPLY_TOKENS,
        ...(reasoning && { reasoningEffort: reasoning }),
      });
    case "openai":
      // OpenAI's older API lets these models use tools only without reasoning.
      return new openai.responses.LLM({
        apiKey: key,
        model,
        // Left out, OpenAI keeps what callers say for a month.
        store: false,
        ...(reasoning && { reasoning: { effort: reasoning } }),
      });
    case "anthropic":
      return new anthropic.LLM({ apiKey: key, model });
    case "google":
      return new google.LLM({ apiKey: key, model });
    default:
      throw cannot(String(provider), "language model");
  }
}

/** The business's own names, de-duplicated. */
export function namesToHear(businessName: string, serviceNames: string[]): string[] {
  return [
    ...new Set([businessName, ...serviceNames].map((t) => t?.trim()).filter(Boolean)),
  ];
}

/** A test comes from a browser's microphone, and every other call from a phone. */
export function buildInputOptions(isTest: boolean): Partial<voice.RoomInputOptions> {
  return {
    // Without it the agent leaves and the caller stays on a silent line.
    deleteRoomOnClose: true,
    ...(!isTest &&
      noiseRemoval && {
        noiseCancellation: noiseRemoval.TelephonyBackgroundVoiceCancellation(),
      }),
  };
}

/** `names` are for speech to text, since a misheard service derails a booking. */
export function buildSessionOptions(
  { speechToText, languageModel, textToSpeech }: Models,
  names: string[],
): voice.AgentSessionOptions {
  const keyterms = namesFor(speechToText, names);
  return {
    stt: buildSTT(speechToText, keyterms),
    llm: buildLLM(languageModel),
    tts: buildTTS(textToSpeech),
    keytermsOptions: { keyterms },
    // Warmth and pace, and none of the "um" or laughter that would sound odd at a front desk.
    // Only LiveKit's own voices take it.
    ...(!textToSpeech.provider && {
      expressive: { speechSteering: { disfluencies: false, nonverbalSounds: false } },
    }),
    turnHandling: {
      // Left undefined on purpose: that provisions the audio TurnDetector and
      // drops the endpointing floor to 300/2500ms. Setting anything forfeits both.
      turnDetection: undefined,
      // Preemptive generation is the latency win and a discarded guess costs
      // only tokens. preemptiveTts turns that guess into audio already in flight.
      preemptiveGeneration: { preemptiveTts: false },
      interruption: {
        // Runs on LiveKit's cloud, which picks it by itself only in development and for agents it hosts.
        mode: isOnLiveKitCloud ? "adaptive" : "vad",
        // Keeps what a caller says over the greeting, or while a booking is being made.
        discardAudioIfUninterruptible: false,
      },
    },
  };
}
