/** What only the real providers confirm: that their lists still have the shape this reads. */
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, db } from "../db/client.ts";
import { integrations } from "../db/schema.ts";
import { AI_JOBS, PROVIDERS_FOR } from "../domain/ai-providers.ts";
import { checkElevenLabsPermissions, listOptions } from "../providers/ai-options.ts";
import { checkUsesTools } from "../providers/tool-check.ts";
import { getProviderKey } from "../repositories/integrations.ts";

const saved = await db.select().from(integrations);
const lists = saved.flatMap(({ businessId, provider }) =>
  AI_JOBS.filter((job) => PROVIDERS_FOR[job].includes(provider)).map((job) => ({
    businessId,
    provider,
    job,
  })),
);

afterAll(() => closeDb());

describe.skipIf(lists.length === 0)("a provider with a saved key", () => {
  it.each(lists)("$provider lists its $job", async ({ businessId, provider, job }) => {
    const key = (await getProviderKey(businessId, provider))!;
    const { models, voices } = await listOptions(provider, job, key);
    expect(models.length).toBeGreaterThan(0);
    expect(voices.length > 0).toBe(job === "text-to-speech");
    if (provider === "elevenlabs") await checkElevenLabsPermissions(key);
    await expect(listOptions(provider, job, `${key}x`)).rejects.toMatchObject({
      status: 400,
    });
    if (job === "language-model") await checkUsesTools(provider, models[0]!.id, key);
  });
});
