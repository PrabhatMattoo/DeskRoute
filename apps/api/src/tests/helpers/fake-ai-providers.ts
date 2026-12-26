import { randomUUID } from "node:crypto";
import { onTestFinished, vi } from "vitest";

const heard = (id: string) => ({
  name: id,
  canonical_name: id,
  languages: ["en"],
  streaming: true,
});

const LISTS: Record<string, unknown> = {
  "api.deepgram.com/v1/auth/token": {},
  "api.deepgram.com/v1/models": {
    stt: [heard("nova-2-general"), heard("nova-3-general")],
    tts: [heard("aura-2-helena-en")],
  },
  "api.deepgram.com/v2/models": {
    stt: [heard("flux-general-en")],
    tts: [heard("flux-sienna-en")],
  },
  "api.elevenlabs.io/v1/models": [],
  "openrouter.ai/api/v1/key": {},
  "openrouter.ai/api/v1/models": { data: [{ id: "openai/gpt-6-luna", name: "Luna" }] },
};

/** What each provider lists for a key. `ai-options.live.test.ts` asks the real ones the same. */
export function fakeAiProviders() {
  const providers = {
    /** The only key that works. Its lists are remembered, so each test has its own. */
    key: `working-${randomUUID()}`,
    /** What ElevenLabs says the key may not do. */
    missingPermission: false,
    /** Whether the language model does as it is asked with a tool. */
    usesTools: true,
    isDown: false,
  };

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (providers.isDown) throw new TypeError("fetch failed");
    const { hostname, pathname } = new URL(url);
    const headers = new Headers(init.headers);
    const sent = headers.get("xi-api-key") ?? headers.get("Authorization") ?? "";
    if (sent.replace(/^(Token|Bearer) /, "") !== providers.key) {
      return Response.json({}, { status: 401 });
    }
    if (pathname.endsWith("/chat/completions")) {
      const message = providers.usesTools ? { tool_calls: [{}] } : { content: "Booked!" };
      return Response.json({ choices: [{ message }] });
    }
    const list = LISTS[hostname + pathname];
    if (list) return Response.json(list);
    // Asked to speak or listen to nothing, which only a missing permission refuses with these words.
    return providers.missingPermission
      ? Response.json({ detail: { status: "missing_permissions" } }, { status: 401 })
      : Response.json({}, { status: 400 });
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  return providers;
}
