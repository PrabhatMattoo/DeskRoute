import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { describe, expect, it, onTestFinished } from "vitest";

const SCRIPT = fileURLToPath(
  new URL("../../../../scripts/prepare-env.sh", import.meta.url),
);

const SECRET = expect.stringMatching(/^[0-9a-f]{64}$/);

function prepareEnv(written: string): string {
  const folder = mkdtempSync(join(tmpdir(), "deskroute-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const file = join(folder, ".env");
  writeFileSync(file, written);
  execFileSync("sh", [SCRIPT, file]);
  return readFileSync(file, "utf8");
}

describe("preparing .env", () => {
  it("makes the secrets of a LiveKit server of your own, and starts what it needs", () => {
    const prepared = parseEnv(
      prepareEnv(
        'LOG_LEVEL=info\nBETTER_AUTH_SECRET=""\n# A note\nS3_ENDPOINT=https://s3',
      ),
    );
    expect(prepared).toEqual({
      LOG_LEVEL: "info",
      BETTER_AUTH_SECRET: SECRET,
      S3_ENDPOINT: "https://s3",
      AGENT_API_KEY: SECRET,
      DATABASE_PASSWORD: SECRET,
      LIVEKIT_API_KEY: SECRET,
      LIVEKIT_API_SECRET: SECRET,
      COMPOSE_PROFILES: "database,livekit,recording",
    });
    expect(prepared.BETTER_AUTH_SECRET).not.toBe(prepared.AGENT_API_KEY);
  });

  /** A changed secret signs the owner out and makes the saved Google access unreadable. */
  it("changes nothing that is set, and starts neither a LiveKit nor a database beside yours", () => {
    const set = `BETTER_AUTH_SECRET="#starts=like a note"\nAGENT_API_KEY = 'kept'\nDATABASE_PASSWORD=kept\nLIVEKIT_URL=wss://a.livekit.cloud\nDATABASE_URL=postgresql://db\nS3_ENDPOINT=https://s3\n`;
    expect(prepareEnv(`${set}COMPOSE_PROFILES=livekit\n`)).toBe(
      `${set}COMPOSE_PROFILES=\n`,
    );
  });
});
