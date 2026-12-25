import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { expect, it, onTestFinished } from "vitest";

const SCRIPT = fileURLToPath(
  new URL("../../../../scripts/fill-secrets.sh", import.meta.url),
);

function fillSecrets(written: string): string {
  const folder = mkdtempSync(join(tmpdir(), "deskroute-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const file = join(folder, ".env");
  writeFileSync(file, written);
  execFileSync("sh", [SCRIPT, file]);
  return readFileSync(file, "utf8");
}

/** A changed secret signs the owner out and makes the saved Google access unreadable. */
it("fills in a blank secret and a missing one, and changes nothing that is set", () => {
  const filled = parseEnv(fillSecrets('PORT=8090\nBETTER_AUTH_SECRET=""\n# A note'));
  expect(filled).toEqual({
    PORT: "8090",
    BETTER_AUTH_SECRET: expect.stringMatching(/^[0-9a-f]{64}$/),
    AGENT_API_KEY: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(filled.BETTER_AUTH_SECRET).not.toBe(filled.AGENT_API_KEY);

  const set = `BETTER_AUTH_SECRET="#starts=like a note"\nAGENT_API_KEY = 'kept'`;
  expect(fillSecrets(set)).toBe(set);
});
