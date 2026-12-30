import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { aiProviderEnum, type AiProvider } from "../../db/schema.ts";
import {
  AI_JOBS,
  AI_PROVIDER_NAMES,
  PROVIDERS_FOR,
  type AiJob,
} from "../../domain/ai-providers.ts";
import {
  checkElevenLabsPermissions,
  listLiveKitOptions,
  listOptions,
  type AiOptions,
} from "../../providers/ai-options.ts";
import { isOnLiveKitCloud } from "../../providers/livekit.ts";
import { checkUsesTools } from "../../providers/tool-check.ts";
import {
  choiceFor,
  chooseForJob,
  deleteProviderKey,
  getProviderKey,
  listIntegrations,
  saveProviderKey,
} from "../../repositories/integrations.ts";
import {
  aiChoiceSchema,
  aiJobParamSchema,
  aiKeySchema,
  aiOptionsQuerySchema,
  aiProviderParamSchema,
} from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body, param, query } from "../../validate.ts";

/** What a provider has for a job, with its saved key. Null is LiveKit. */
async function optionsOf(
  businessId: string,
  job: AiJob,
  provider: AiProvider | null,
): Promise<AiOptions> {
  if (!provider) {
    if (isOnLiveKitCloud) return listLiveKitOptions(job);
    throw new ApiError(400, "LiveKit runs no models on this server. Choose a provider.");
  }
  const name = AI_PROVIDER_NAMES[provider];
  if (!PROVIDERS_FOR[job].includes(provider)) {
    throw new ApiError(400, `${name} can't do that. Choose another provider.`);
  }
  const key = await getProviderKey(businessId, provider);
  if (!key) throw new ApiError(400, `${name} isn't connected. Add its key first.`);
  return listOptions(provider, job, key);
}

/** A provider's list is what exists. An empty one means there is nothing to choose. */
function mustBeOffered(id: string | null, options: { id: string }[], what: string) {
  if (options.length === 0 ? id === null : options.some((option) => option.id === id)) {
    return;
  }
  throw new ApiError(400, `That ${what} isn't available with this key. Choose another.`);
}

export const integrations = new Hono<BusinessEnv>()
  .get("/", async (c) => {
    const business = c.get("business");
    const saved = await listIntegrations(business.id);
    return c.json({
      hasLiveKitInference: isOnLiveKitCloud,
      providers: aiProviderEnum.enumValues.map((provider) => ({
        provider,
        name: AI_PROVIDER_NAMES[provider],
        /** Null while no key is saved. */
        key: saved.get(provider) ?? null,
      })),
      jobs: AI_JOBS.map((job) => ({
        job,
        providers: PROVIDERS_FOR[job],
        chosen: choiceFor(business, job),
      })),
    });
  })
  .get(
    "/jobs/:job/options",
    param(aiJobParamSchema),
    query(aiOptionsQuerySchema),
    async (c) => {
      const { provider = null } = c.req.valid("query");
      const { job } = c.req.valid("param");
      return c.json(await optionsOf(c.get("business").id, job, provider));
    },
  )
  .put("/jobs/:job", param(aiJobParamSchema), body(aiChoiceSchema), async (c) => {
    const businessId = c.get("business").id;
    const { job } = c.req.valid("param");
    const choice = c.req.valid("json");
    // Given back, rather than given to somebody.
    if (choice.provider || choice.model) {
      const { models, voices } = await optionsOf(businessId, job, choice.provider);
      const { model } = choice;
      mustBeOffered(model, models, "model");
      mustBeOffered(
        choice.voice,
        voices.filter(({ modelIds }) => !modelIds || modelIds.includes(model ?? "")),
        "voice",
      );
      if (job === "language-model" && choice.provider) {
        const key = await getProviderKey(businessId, choice.provider);
        await checkUsesTools(choice.provider, model!, key!);
      }
    }
    await chooseForJob(businessId, job, choice);
    return c.body(null, 204);
  })
  .put("/keys/:provider", param(aiProviderParamSchema), body(aiKeySchema), async (c) => {
    const { provider } = c.req.valid("param");
    const { key } = c.req.valid("json");
    // Its list only comes back for a key that works.
    const job = AI_JOBS.find((each) => PROVIDERS_FOR[each].includes(provider))!;
    await listOptions(provider, job, key);
    if (provider === "elevenlabs") await checkElevenLabsPermissions(key);
    await saveProviderKey(c.get("business").id, provider, key);
    return c.body(null, 204);
  })
  .delete("/keys/:provider", param(aiProviderParamSchema), async (c) => {
    await deleteProviderKey(c.get("business").id, c.req.valid("param").provider);
    return c.body(null, 204);
  });
