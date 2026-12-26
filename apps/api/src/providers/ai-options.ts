/** Asks each provider what a key can use. A list only comes back for a key that works, so it is the key's check too. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "../api-error.ts";
import type { AiProvider } from "../db/schema.ts";
import {
  AI_PROVIDER_NAMES,
  learnsNames,
  SUGGESTED,
  type AiJob,
} from "../domain/ai-providers.ts";
import { LIVEKIT_MODELS, LIVEKIT_VOICES } from "../domain/livekit-models.ts";
import { env } from "../env.ts";

const TIMEOUT_MS = 10_000;

/** Every ElevenLabs account has this voice. */
const SARAH = "EXAVITQu4vr4xnSDxMaL";

type AiModel = {
  id: string;
  name: string;
  /** False when speech to text can't be sent the business's own names, which it then mishears. */
  learnsNames: boolean;
};

export type AiVoice = {
  id: string;
  name: string;
  /** What tells two voices apart before they are played. */
  detail: string | null;
  sampleUrl: string | null;
  /** The models that have it. Null where every one does. */
  modelIds: string[] | null;
};

export type AiOptions = { models: AiModel[]; voices: AiVoice[] };

const model = (id: string, name = id, canLearnNames = true): AiModel => ({
  id,
  name,
  learnsNames: canLearnNames,
});

const GENDERS: Record<string, string> = { feminine: "female", masculine: "male" };

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

const describe = (...facts: (string | null | undefined)[]) =>
  facts.filter(Boolean).join(", ") || null;

/** The answer's text, once the key itself is known to be good. */
export async function reach(provider: AiProvider, url: string, init: RequestInit) {
  const name = AI_PROVIDER_NAMES[provider];
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
  }).catch(() => null);
  const text = (await res?.text().catch(() => null)) ?? "";
  if (res && !res.ok && /insufficient_quota|credit balance|"code":402/.test(text)) {
    throw new ApiError(
      400,
      `${name} needs credit for that. Add credit, or choose another.`,
    );
  }
  if (!res || res.status === 429 || res.status >= 500) {
    throw new ApiError(503, `${name} isn't answering. Try again in a moment.`);
  }
  if (text.includes("missing_permissions")) {
    throw new ApiError(
      400,
      "That key needs access to Text to Speech, Speech to Text, Voices and Models.",
    );
  }
  // Google answers 400 for a key that isn't one, in words that depend on the address.
  if ([401, 403].includes(res.status) || /API_KEY_INVALID|valid API key/i.test(text)) {
    throw new ApiError(400, `${name} didn't accept that key. Check it, then try again.`);
  }
  return { ok: res.ok, status: res.status, text };
}

async function ask<T>(
  provider: AiProvider,
  url: string,
  shape: z.ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
  const { ok, status, text } = await reach(provider, url, init);
  if (!ok) throw new Error(`${provider} answered ${status} for its list`);
  return shape.parse(JSON.parse(text));
}

const deepgramModel = z.object({
  name: z.string(),
  canonical_name: z.string(),
  languages: z.array(z.string()).nullish(),
  streaming: z.boolean().nullish(),
  metadata: z
    .object({
      accent: z.string().nullish(),
      sample: z.string().nullish(),
      tags: z.array(z.string()).nullish(),
    })
    .nullish(),
});

const deepgramModels = z.object({
  stt: z.array(deepgramModel),
  tts: z.array(deepgramModel),
});

const speaksEnglish = ({ languages }: { languages?: string[] | null | undefined }) =>
  Boolean(languages?.some((language) => language.startsWith("en")));

/** A Deepgram voice is named after the model it belongs to, longest name first. */
const DEEPGRAM_VOICE_MODELS = [
  model("aura-2", "Aura-2"),
  model("flux", "Flux"),
  model("aura", "Aura"),
];

const WORDS: Record<string, string> = { en: "English", multi: "Multilingual" };

/** "nova-3-general" as "Nova-3 General". */
const readableModel = (id: string) =>
  id
    .replace(/^([a-z]+)-(\d)/, "$1_$2")
    .split("-")
    .map((word) => WORDS[word] ?? capitalized(word).replace("_", "-"))
    .join(" ");

async function deepgram(key: string, job: AiJob): Promise<AiOptions> {
  const headers = { Authorization: `Token ${key}` };
  const url = "https://api.deepgram.com";
  // The lists are open to anyone, so the key is asked about by itself. Flux has a list of its own.
  const [, older, flux] = await Promise.all([
    ask("deepgram", `${url}/v1/auth/token`, z.unknown(), { headers }),
    ask("deepgram", `${url}/v1/models`, deepgramModels, { headers }),
    ask("deepgram", `${url}/v2/models`, deepgramModels, { headers }),
  ]);
  if (job === "speech-to-text") {
    const heard = [
      ...flux.stt.filter(({ canonical_name: id }) => !/-v\d/.test(id)),
      ...older.stt.filter(({ streaming }) => streaming),
    ];
    return {
      models: heard
        .filter(speaksEnglish)
        .map(({ canonical_name: id }) =>
          model(id, readableModel(id), learnsNames("deepgram", id)),
        ),
      voices: [],
    };
  }
  const voices = [...flux.tts, ...older.tts].filter(speaksEnglish);
  return {
    models: DEEPGRAM_VOICE_MODELS,
    voices: voices.map(({ canonical_name: id, name, metadata }) => ({
      id,
      name: capitalized(name),
      detail: describe(metadata?.accent, GENDERS[metadata?.tags?.[0] ?? ""]),
      sampleUrl: metadata?.sample ?? null,
      modelIds: [DEEPGRAM_VOICE_MODELS.find((family) => id.startsWith(family.id))!.id],
    })),
  };
}

/** The two LiveKit's plugin can listen with live. ElevenLabs leaves them out of its list. */
const SCRIBE = [
  model("scribe_v2_realtime", "Scribe v2 Realtime"),
  model("scribe_v3_live", "Scribe v3 Live"),
];

const elevenLabsVoices = z.object({
  voices: z.array(
    z.object({
      voice_id: z.string(),
      name: z.string(),
      preview_url: z.string().nullish(),
      labels: z.record(z.string(), z.string()).nullish(),
    }),
  ),
  has_more: z.boolean(),
  next_page_token: z.string().nullish(),
});

async function elevenLabsVoiceList(headers: Record<string, string>): Promise<AiVoice[]> {
  const voices: AiVoice[] = [];
  let page: string | null | undefined;
  do {
    const answer = await ask(
      "elevenlabs",
      `https://api.elevenlabs.io/v2/voices?page_size=100${page ? `&next_page_token=${encodeURIComponent(page)}` : ""}`,
      elevenLabsVoices,
      { headers },
    );
    for (const { voice_id: id, name, preview_url, labels } of answer.voices) {
      voices.push({
        id,
        name: name.split(" - ")[0]!,
        detail: describe(labels?.accent && capitalized(labels.accent), labels?.gender),
        sampleUrl: preview_url ?? null,
        modelIds: null,
      });
    }
    page = answer.has_more ? answer.next_page_token : null;
  } while (page);
  return voices;
}

async function elevenLabs(key: string, job: AiJob): Promise<AiOptions> {
  const headers = { "xi-api-key": key };
  const [models, voices] = await Promise.all([
    ask(
      "elevenlabs",
      "https://api.elevenlabs.io/v1/models",
      z.array(
        z.object({
          model_id: z.string(),
          name: z.string(),
          can_do_text_to_speech: z.boolean().nullish(),
        }),
      ),
      { headers },
    ),
    job === "text-to-speech" ? elevenLabsVoiceList(headers) : [],
  ]);
  if (job === "speech-to-text") return { models: SCRIBE, voices };
  return {
    models: models
      .filter((option) => option.can_do_text_to_speech)
      .map(({ model_id: id, name }) => model(id, name)),
    voices,
  };
}

/** Asked for nothing, so only a key without the permission is refused. One character is spent. */
export async function checkElevenLabsPermissions(key: string): Promise<void> {
  const url = "https://api.elevenlabs.io/v1";
  const withoutFile = new FormData();
  withoutFile.set("model_id", "scribe_v2");
  const answers = await Promise.all([
    fetch(`${url}/speech-to-text`, {
      method: "POST",
      headers: { "xi-api-key": key },
      body: withoutFile,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
    fetch(`${url}/text-to-speech/${SARAH}`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  ]);
  const texts = await Promise.all(answers.map((res) => res.text()));
  if (texts.some((text) => text.includes("missing_permissions"))) {
    throw new ApiError(
      400,
      "That key needs access to Text to Speech, Speech to Text, Voices and Models.",
    );
  }
}

const SONIC = ["sonic-3.6", "sonic-3.5", "sonic-3"].map((id) =>
  model(id, id.replace("sonic", "Sonic").replace("-", " ")),
);

async function cartesia(key: string): Promise<AiOptions> {
  const shape = z.object({
    data: z.array(
      z.object({ id: z.string(), name: z.string(), gender: z.string().nullish() }),
    ),
    has_more: z.boolean(),
  });
  const voices: AiVoice[] = [];
  let after = "";
  do {
    const answer = await ask(
      "cartesia",
      `https://api.cartesia.ai/voices?limit=100&language=en${after && `&starting_after=${after}`}`,
      shape,
      { headers: { Authorization: `Bearer ${key}`, "Cartesia-Version": "2026-03-01" } },
    );
    for (const { id, name, gender } of answer.data) {
      voices.push({
        id,
        name: name.split(" - ")[0]!,
        detail: describe(GENDERS[gender ?? ""]),
        sampleUrl: null,
        modelIds: null,
      });
    }
    after = answer.has_more ? (answer.data.at(-1)?.id ?? "") : "";
  } while (after);
  return { models: SONIC, voices };
}

const onlyModels = (models: AiModel[]): AiOptions => ({ models, voices: [] });

/** OpenAI lists everything it makes. These are the ones that hold a conversation in text. */
const CHATS = /^(gpt-|chatgpt-|o\d)/;
const DOES_SOMETHING_ELSE =
  /audio|realtime|transcribe|tts|image|search|live|codex|instruct|whisper|cyber|embedding|computer/;

async function openAi(key: string): Promise<AiOptions> {
  const { data } = await ask(
    "openai",
    "https://api.openai.com/v1/models",
    z.object({ data: z.array(z.object({ id: z.string() })) }),
    { headers: { Authorization: `Bearer ${key}` } },
  );
  return onlyModels(
    data
      .filter(({ id }) => CHATS.test(id) && !DOES_SOMETHING_ELSE.test(id))
      .map(({ id }) => model(id)),
  );
}

async function anthropic(key: string): Promise<AiOptions> {
  const { data } = await ask(
    "anthropic",
    "https://api.anthropic.com/v1/models?limit=1000",
    z.object({ data: z.array(z.object({ id: z.string(), display_name: z.string() })) }),
    { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } },
  );
  return onlyModels(data.map(({ id, display_name }) => model(id, display_name)));
}

async function google(key: string): Promise<AiOptions> {
  const { models } = await ask(
    "google",
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    z.object({
      models: z.array(
        z.object({
          name: z.string(),
          displayName: z.string().nullish(),
          supportedGenerationMethods: z.array(z.string()).nullish(),
        }),
      ),
    }),
    { headers: { "x-goog-api-key": key } },
  );
  return onlyModels(
    models
      .map(({ name, ...rest }) => ({ ...rest, id: name.replace("models/", "") }))
      .filter(
        ({ id, supportedGenerationMethods }) =>
          id.startsWith("gemini") &&
          supportedGenerationMethods?.includes("generateContent") &&
          !DOES_SOMETHING_ELSE.test(id),
      )
      .map(({ id, displayName }) => model(id, displayName ?? id)),
  );
}

async function openRouter(key: string): Promise<AiOptions> {
  const headers = { Authorization: `Bearer ${key}` };
  const url = "https://openrouter.ai/api/v1";
  const [, { data }] = await Promise.all([
    ask("openrouter", `${url}/key`, z.unknown(), { headers }),
    // Booking depends on tools, so a model without them is of no use.
    ask(
      "openrouter",
      `${url}/models?supported_parameters=tools`,
      z.object({ data: z.array(z.object({ id: z.string(), name: z.string() })) }),
      { headers },
    ),
  ]);
  return onlyModels(
    data
      .filter(({ id }) => !id.endsWith(":batch"))
      .map(({ id, name }) => model(id, name)),
  );
}

const LISTS: Record<AiProvider, (key: string, job: AiJob) => Promise<AiOptions>> = {
  deepgram,
  elevenlabs: elevenLabs,
  cartesia,
  openai: openAi,
  anthropic,
  google,
  openrouter: openRouter,
};

/** The tested ones first and in their own order, then the rest as the provider sends them. */
function suggestedFirst<T extends { id: string }>(
  options: T[],
  suggested: readonly string[] = [],
): T[] {
  const rank = ({ id }: T) => suggested.indexOf(id) + 1 || Infinity;
  const once = [...new Map(options.map((option) => [option.id, option])).values()];
  return once.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
}

/** A LiveKit server of the owner's own carries calls and runs no models. */
export const hasLiveKitInference = new URL(env.LIVEKIT_URL).hostname.endsWith(
  ".livekit.cloud",
);

export function listLiveKitOptions(job: AiJob): AiOptions {
  const models = Object.entries(LIVEKIT_MODELS[job]).map(([id, name]) =>
    model(id, name, job !== "speech-to-text" || learnsNames(null, id)),
  );
  if (job !== "text-to-speech") return onlyModels(models);
  return {
    models,
    voices: Object.entries(LIVEKIT_VOICES).flatMap(([maker, voices]) =>
      voices.map(([id, name, detail]) => ({
        id,
        name,
        detail,
        sampleUrl: null,
        modelIds: models.flatMap((option) =>
          option.id.startsWith(maker) ? [option.id] : [],
        ),
      })),
    ),
  };
}

/** Long enough to choose from a list and save, so that saving doesn't fetch it all again. */
const REMEMBERED_MS = 10 * 60 * 1_000;

const remembered = new Map<string, { options: AiOptions; until: number }>();

export async function listOptions(
  provider: AiProvider,
  job: AiJob,
  key: string,
): Promise<AiOptions> {
  // The key itself is not kept in memory for it.
  const id = createHash("sha256").update(`${provider} ${job} ${key}`).digest("hex");
  for (const [old, { until }] of remembered) {
    if (until < Date.now()) remembered.delete(old);
  }
  const known = remembered.get(id);
  if (known) return known.options;

  const { models, voices } = await LISTS[provider](key, job);
  const suggested = SUGGESTED[provider];
  const options = {
    models: suggestedFirst(models, suggested?.models),
    voices: suggestedFirst(voices, suggested?.voices),
  };
  remembered.set(id, { options, until: Date.now() + REMEMBERED_MS });
  return options;
}
