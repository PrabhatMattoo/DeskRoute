import { defineConfig } from "vitest/config";

/** Made up, so no test here can reach a real account. */
const env = {
  PORT: "8090",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none",
  BETTER_AUTH_SECRET: "test-secret-of-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:5173",
  AGENT_API_KEY: "test-agent-key-of-at-least-32-characters",
  API_URL: "http://api.example.com",
  LIVEKIT_URL: "wss://test.livekit.cloud",
  LIVEKIT_API_KEY: "test-key",
  LIVEKIT_API_SECRET: "test-secret",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  LLM_MODEL: "anthropic/claude-haiku-4.5",
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
};

const INTEGRATION = "**/*.int.test.ts";
/** One of them checks the real calendar, and the other talks to the real agent. */
const LIVE = "apps/api/src/tests/*.live.test.ts";
const CONVERSATIONS = "apps/voice/src/tests/*.live.test.ts";
const HELPERS = "apps/api/src/tests/helpers";

const database = {
  globalSetup: [`${HELPERS}/database.ts`],
  setupFiles: [`${HELPERS}/setup.int.ts`],
};

/** These come from the agent's own settings, since the conversations are held with the real model. */
const withoutModels = Object.fromEntries(
  Object.entries(env).filter(([name]) => !/^(LIVEKIT|LLM|OPENROUTER)_/.test(name)),
);

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          env,
          include: ["apps/{api,voice}/src/tests/*.test.ts"],
          exclude: [INTEGRATION, LIVE, CONVERSATIONS],
        },
      },
      {
        test: {
          name: "int",
          env,
          include: [INTEGRATION],
          ...database,
        },
      },
      {
        test: {
          name: "live",
          include: [LIVE],
          testTimeout: 60_000,
        },
      },
      {
        test: {
          name: "conversations",
          env: withoutModels,
          include: [CONVERSATIONS],
          ...database,
          testTimeout: 60_000,
        },
      },
      "apps/web",
    ],
  },
});
