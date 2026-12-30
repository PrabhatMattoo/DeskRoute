import { settingsOf } from "api/tests/compose";
import { expect, it } from "vitest";
import { envSchema } from "../env.ts";

/** It talks to strangers, so a secret of the owner's must not be there to find. */
it("hands the agent the settings it reads and no other", () => {
  expect(settingsOf("voice")).toEqual(Object.keys(envSchema.shape).sort());
});
