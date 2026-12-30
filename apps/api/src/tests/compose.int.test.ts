import { expect, it } from "vitest";
import { envSchema } from "../env.ts";
import { settingsOf } from "./helpers/compose.ts";

/** An optional one that never arrives turns a feature off without a word. */
it("hands the API every setting it reads", () => {
  expect(settingsOf("api")).toEqual(Object.keys(envSchema.shape).sort());
});
