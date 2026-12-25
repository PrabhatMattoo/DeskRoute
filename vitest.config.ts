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
  SUMMARY_LLM_MODEL: "openai/gpt-4o-mini",
};

const INTEGRATION = "**/*.int.test.ts";
const LIVE = "**/*.live.test.ts";
const HELPERS = "apps/api/src/tests/helpers";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          env,
          include: ["apps/{api,voice}/src/tests/*.test.ts"],
          exclude: [INTEGRATION, LIVE],
        },
      },
      {
        test: {
          name: "int",
          env,
          include: [INTEGRATION],
          globalSetup: [`${HELPERS}/database.ts`],
          setupFiles: [`${HELPERS}/setup.int.ts`],
        },
      },
      { test: { name: "live", include: [LIVE], testTimeout: 60_000 } },
      "apps/web",
    ],
  },
});
