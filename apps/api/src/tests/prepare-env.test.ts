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
      COMPOSE_PROFILES: "database,livekit,phone,recording",
    });
    expect(prepared.BETTER_AUTH_SECRET).not.toBe(prepared.AGENT_API_KEY);
  });

  /** The file it adds is what keeps the dashboard from everybody else on the network. */
  it("keeps DeskRoute to your own computer, until it gets a domain", () => {
    const local = prepareEnv('PUBLIC_URL="http://localhost:9797"\n');
    expect(parseEnv(local)).toMatchObject({
      COMPOSE_FILE: "compose.yaml:compose.local.yaml",
      LOCAL_PORT: "9797",
      COMPOSE_PROFILES: "database,livekit",
    });

    const moved = local.replace("http://localhost:9797", "https://desk.example.com");
    expect(parseEnv(prepareEnv(moved))).not.toHaveProperty("COMPOSE_FILE");
  });

  /** A changed secret signs the owner out and makes the saved Google access unreadable. */
  it("changes nothing that is set, and starts neither a LiveKit nor a database beside yours", () => {
    const set = `BETTER_AUTH_SECRET="#starts=like a note"\nAGENT_API_KEY = 'kept'\nDATABASE_PASSWORD=kept\nLIVEKIT_URL=wss://a.livekit.cloud\nDATABASE_URL=postgresql://db\nS3_ENDPOINT=https://s3\n`;
    expect(prepareEnv(`${set}COMPOSE_PROFILES=livekit\n`)).toBe(
      `${set}COMPOSE_PROFILES=\n`,
    );
  });
});
