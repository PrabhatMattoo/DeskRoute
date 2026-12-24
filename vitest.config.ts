import { defineConfig } from "vitest/config";

/** Made up, so no unit or integration test can reach a real account. */
const env = {
  PORT: "8080",
  DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none",
  LIVEKIT_URL: "wss://test.livekit.cloud",
  LIVEKIT_API_KEY: "test-key",
  LIVEKIT_API_SECRET: "test-secret",
  BETTER_AUTH_SECRET: "test-secret-of-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:5173",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  LLM_MODEL: "anthropic/claude-haiku-4.5",
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  SUMMARY_LLM_MODEL: "openai/gpt-4o-mini",
};

const INTEGRATION = "**/*.int.test.ts";
const LIVE = "**/*.live.test.ts";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          env,
          include: ["{apps/api,apps/voice,packages/core}/**/*.test.ts"],
          exclude: ["**/node_modules/**", INTEGRATION, LIVE],
          setupFiles: ["tests/setup.unit.ts"],
        },
      },
      {
        test: {
          name: "int",
          env,
          include: [`{apps,packages}/${INTEGRATION}`],
          globalSetup: ["tests/database.ts"],
          setupFiles: ["tests/setup.int.ts"],
        },
      },
      {
        test: {
          name: "live",
          include: [`{apps,packages}/${LIVE}`],
          testTimeout: 60_000,
        },
      },
      "apps/web",
    ],
  },
});
