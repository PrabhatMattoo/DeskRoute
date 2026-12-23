import { initializeLogger } from "@livekit/agents";

/** Real credentials and accounts. A surviving placeholder would mean the suite tests a fake. */
initializeLogger({ pretty: false, level: "warn" });

/** Placeholder values from `vitest.config.ts`. Their presence means a leak. */
const PLACEHOLDERS: Record<string, string> = {
  BETTER_AUTH_SECRET: "test-secret-of-at-least-32-characters",
  LIVEKIT_API_KEY: "test-key",
  DATABASE_URL: "postgresql://deskroute:deskroute@localhost:5433/deskroute_test",
};

const leaked = Object.entries(PLACEHOLDERS)
  .filter(([key, placeholder]) => process.env[key] === placeholder)
  .map(([key]) => key);

if (leaked.length > 0) {
  throw new Error(
    `[live] refusing to run: ${leaked.join(", ")} still holds the placeholder ` +
      `value from vitest.config.ts, so these tests would exercise a fake. The ` +
      `live project must load apps/voice/.env, not the dummy test environment.`,
  );
}

const REQUIRED = ["DATABASE_URL", "BETTER_AUTH_SECRET"] as const;
const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(
    `[live] missing ${missing.join(", ")}. These tests need real credentials — ` +
      `fill in apps/voice/.env before running \`pnpm test:live\`.`,
  );
}
