import { symmetricDecrypt } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { businesses, integrations } from "../db/schema.ts";
import { env } from "../env.ts";
import { makeBusiness, makeProviderKey } from "./helpers/factories.ts";
import { fakeAiProviders } from "./helpers/fake-ai-providers.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const HEARS = { provider: "deepgram", model: "nova-3-general", voice: null };
const SPEAKS = { provider: "deepgram", model: "aura-2", voice: "aura-2-helena-en" };
const THINKS = { provider: "openrouter", model: "openai/gpt-6-luna", voice: null };

async function setUp() {
  const providers = fakeAiProviders();
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const path = "/api/admin/integrations";
  return {
    providers,
    business,
    choose: async (job: string, choice: Record<string, unknown>) =>
      (await send("PUT", `${path}/jobs/${job}`, choice, cookie)).status,
    connect: async (provider: string, key: string) =>
      (await send("PUT", `${path}/keys/${provider}`, { key }, cookie)).status,
    removeKey: async (provider: string) =>
      (await send("DELETE", `${path}/keys/${provider}`, undefined, cookie)).status,
    shown: async () => (await send("GET", path, undefined, cookie)).text(),
    saved: async () => ({
      keys: await db.select().from(integrations),
      business: (
        await db.select().from(businesses).where(eq(businesses.id, business.id))
      )[0]!,
    }),
  };
}

describe("connecting a provider", () => {
  it("keeps the key unreadable, and shows only its last four characters", async () => {
    const { providers, business, connect, shown, saved } = await setUp();
    const { key } = providers;

    expect(await connect("deepgram", ` ${key}\n`)).toBe(204);

    const [row] = (await saved()).keys;
    expect(row).toMatchObject({ businessId: business.id, provider: "deepgram" });
    expect(row!.encryptedKey).not.toContain(key);
    expect(
      await symmetricDecrypt({ key: env.BETTER_AUTH_SECRET, data: row!.encryptedKey }),
    ).toBe(key);
    const answer = await shown();
    expect(answer).toContain(`"lastFour":"${key.slice(-4)}"`);
    expect(answer).not.toContain(key.slice(-5));
    expect(answer).not.toContain(row!.encryptedKey);
  });

  it("keeps the key that works when a new one can't be used", async () => {
    const { providers, business, connect, saved } = await setUp();
    await makeProviderKey(business.id, "elevenlabs", "an-older-key");
    const before = await saved();

    expect(await connect("elevenlabs", "wrong")).toBe(400);
    providers.missingPermission = true;
    expect(await connect("elevenlabs", providers.key)).toBe(400);
    providers.isDown = true;
    expect(await connect("openrouter", providers.key)).toBe(503);

    expect(await saved()).toEqual(before);
  });
});

describe("choosing who does a job", () => {
  it("starts with LiveKit, and takes another of its models without a key", async () => {
    const { choose, shown } = await setUp();
    const speaking = async () =>
      JSON.parse(await shown()).jobs.find(
        ({ job }: { job: string }) => job === "text-to-speech",
      ).chosen;
    const { model, voice } = await speaking();
    expect(voice).not.toBeNull();

    const other = { provider: null, model: "deepgram/aura-2", voice: "athena" };
    expect(await choose("text-to-speech", { ...other, voice })).toBe(400);
    expect(await choose("text-to-speech", other)).toBe(204);
    expect(await speaking()).toEqual(other);
    expect(model).not.toBe(other.model);
  });

  it("takes what the provider has for its key, and saves nothing else", async () => {
    const { providers, business, choose, saved } = await setUp();
    await makeProviderKey(business.id, "deepgram", providers.key);
    expect(await choose("speech-to-text", HEARS)).toBe(204);
    const before = await saved();
    expect(before.business).toMatchObject({
      speechToTextProvider: "deepgram",
      speechToTextModel: HEARS.model,
    });

    // It isn't connected.
    expect(await choose("language-model", THINKS)).toBe(400);
    expect(await choose("speech-to-text", { ...HEARS, model: "made-up" })).toBe(400);
    // A voice of another model.
    expect(await choose("text-to-speech", { ...SPEAKS, model: "flux" })).toBe(400);
    // It is connected, and this isn't its job.
    expect(await choose("language-model", SPEAKS)).toBe(400);

    expect(await saved()).toEqual(before);
  });

  it("refuses a language model that only says it has booked", async () => {
    const { providers, business, choose, saved } = await setUp();
    await makeProviderKey(business.id, "openrouter", providers.key);
    const before = await saved();
    providers.usesTools = false;
    expect(await choose("language-model", THINKS)).toBe(400);
    expect(await saved()).toEqual(before);

    providers.usesTools = true;
    expect(await choose("language-model", THINKS)).toBe(204);
  });

  it("gives every job back to LiveKit when the key is removed", async () => {
    const { business, removeKey, saved } = await setUp();
    await makeProviderKey(business.id, "deepgram", "a-key", {
      speechToTextProvider: "deepgram",
      speechToTextModel: HEARS.model,
      textToSpeechProvider: "deepgram",
      textToSpeechModel: SPEAKS.model,
      voice: SPEAKS.voice,
    });
    await makeProviderKey(business.id, "openrouter", "a-key", {
      languageModelProvider: "openrouter",
      languageModel: THINKS.model,
    });

    expect(await removeKey("deepgram")).toBe(204);

    const after = await saved();
    expect(after.keys).toMatchObject([{ provider: "openrouter" }]);
    expect(after.business).toMatchObject({
      speechToTextProvider: null,
      speechToTextModel: null,
      textToSpeechProvider: null,
      voice: null,
      languageModelProvider: "openrouter",
    });
  });
});
