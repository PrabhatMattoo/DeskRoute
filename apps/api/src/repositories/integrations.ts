import { and, eq } from "drizzle-orm";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { db } from "../db/client.ts";
import { businesses, integrations, type AiProvider } from "../db/schema.ts";
import {
  AI_JOBS,
  learnsNames,
  reasoningFor,
  type AiJob,
} from "../domain/ai-providers.ts";
import { LIVEKIT_MODELS, LIVEKIT_VOICES } from "../domain/livekit-models.ts";
import { env } from "../env.ts";
import { hasLiveKitInference } from "../providers/ai-options.ts";
import type { Business } from "./businesses.ts";

const ofBusiness = (businessId: string, provider: AiProvider) =>
  and(eq(integrations.businessId, businessId), eq(integrations.provider, provider));

const decrypted = (data: string) =>
  symmetricDecrypt({ key: env.BETTER_AUTH_SECRET, data });

/** Each saved key by its provider, as its last four characters and never whole. */
export async function listIntegrations(businessId: string) {
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.businessId, businessId));
  return new Map(
    await Promise.all(
      rows.map(async ({ provider, encryptedKey, savedAt }) => {
        const lastFour = (await decrypted(encryptedKey)).slice(-4);
        return [provider, { lastFour, savedAt }] as const;
      }),
    ),
  );
}

export async function getProviderKey(
  businessId: string,
  provider: AiProvider,
): Promise<string | null> {
  const [saved] = await db
    .select({ data: integrations.encryptedKey })
    .from(integrations)
    .where(ofBusiness(businessId, provider));
  return saved ? decrypted(saved.data) : null;
}

type AiChoice = {
  provider: AiProvider | null;
  model: string | null;
  voice: string | null;
};

const fieldsOf: Record<AiJob, (choice: AiChoice) => Partial<Business>> = {
  "speech-to-text": ({ provider, model }) => ({
    speechToTextProvider: provider,
    speechToTextModel: model,
  }),
  "text-to-speech": ({ provider, model, voice }) => ({
    textToSpeechProvider: provider,
    textToSpeechModel: model,
    voice,
  }),
  "language-model": ({ provider, model }) => ({
    languageModelProvider: provider,
    languageModel: model,
  }),
};

/** Nothing chosen is what a new business starts with, the first of LiveKit's own. */
const LIVEKIT_CHOICE: Record<AiJob, AiChoice> = {
  "speech-to-text": {
    provider: null,
    model: Object.keys(LIVEKIT_MODELS["speech-to-text"])[0]!,
    voice: null,
  },
  "text-to-speech": {
    provider: null,
    model: Object.keys(LIVEKIT_MODELS["text-to-speech"])[0]!,
    voice: Object.values(LIVEKIT_VOICES)[0]![0]![0],
  },
  "language-model": {
    provider: null,
    model: Object.keys(LIVEKIT_MODELS["language-model"])[0]!,
    voice: null,
  },
};

const chosen: Record<AiJob, (business: Business) => AiChoice> = {
  "speech-to-text": (business) => ({
    provider: business.speechToTextProvider,
    model: business.speechToTextModel,
    voice: null,
  }),
  "text-to-speech": (business) => ({
    provider: business.textToSpeechProvider,
    model: business.textToSpeechModel,
    voice: business.voice,
  }),
  "language-model": (business) => ({
    provider: business.languageModelProvider,
    model: business.languageModel,
    voice: null,
  }),
};

export function choiceFor(business: Business, job: AiJob): AiChoice {
  const choice = chosen[job](business);
  return choice.model ? choice : LIVEKIT_CHOICE[job];
}

/** Who does one job on a call, and the key to use them with. */
async function modelFor(business: Business, job: AiJob) {
  const { provider, model, voice } = choiceFor(business, job);
  const key = provider && (await getProviderKey(business.id, provider));
  return { provider, model: model!, voice, key };
}

/** Everything the agent needs to hear, think and speak. It holds whole keys, so only a call opening may answer with it. */
export async function modelsForCall(business: Business) {
  const [speechToText, languageModel, textToSpeech] = await Promise.all([
    modelFor(business, "speech-to-text"),
    modelFor(business, "language-model"),
    modelFor(business, "text-to-speech"),
  ]);
  return {
    speechToText: {
      ...speechToText,
      learnsNames: learnsNames(speechToText.provider, speechToText.model),
    },
    languageModel: { ...languageModel, reasoning: reasoningFor(languageModel.model) },
    textToSpeech,
  };
}

/** The jobs nobody can do, on a server where LiveKit runs no models. */
export const jobsWithNobody = (business: Business) =>
  hasLiveKitInference ? [] : AI_JOBS.filter((job) => !chosen[job](business).provider);

export async function saveProviderKey(
  businessId: string,
  provider: AiProvider,
  key: string,
): Promise<void> {
  const encryptedKey = await symmetricEncrypt({ key: env.BETTER_AUTH_SECRET, data: key });
  const saved = { encryptedKey, savedAt: new Date() };
  await db
    .insert(integrations)
    .values({ businessId, provider, ...saved })
    .onConflictDoUpdate({
      target: [integrations.businessId, integrations.provider],
      set: saved,
    });
}

export async function chooseForJob(
  businessId: string,
  job: AiJob,
  choice: AiChoice,
): Promise<void> {
  await db
    .update(businesses)
    .set({ ...fieldsOf[job](choice), updatedAt: new Date() })
    .where(eq(businesses.id, businessId));
}

const providerOf = {
  "speech-to-text": businesses.speechToTextProvider,
  "text-to-speech": businesses.textToSpeechProvider,
  "language-model": businesses.languageModelProvider,
};

/** Every job the provider has goes back to LiveKit with it. */
export async function deleteProviderKey(
  businessId: string,
  provider: AiProvider,
): Promise<void> {
  const none: AiChoice = { provider: null, model: null, voice: null };
  await db.transaction(async (tx) => {
    for (const job of AI_JOBS) {
      await tx
        .update(businesses)
        .set({ ...fieldsOf[job](none), updatedAt: new Date() })
        .where(and(eq(businesses.id, businessId), eq(providerOf[job], provider)));
    }
    await tx.delete(integrations).where(ofBusiness(businessId, provider));
  });
}
