import { expect, it } from "vitest";
import { buildGreeting } from "../domain/disclosure.ts";

/** Rows already written name these wordings by id, so changing one means a new id. */
it("says it is an AI before the owner's words, and that it records only when it does", () => {
  expect(buildGreeting("Hi!", true)).toEqual({
    text: "Just so you know, you're speaking with an AI assistant, and this call is recorded. Hi!",
    version: "2026-08-v1",
  });
  expect(buildGreeting("Hi!", false)).toEqual({
    text: "Just so you know, you're speaking with an AI assistant. Hi!",
    version: "2026-08-norec-v1",
  });
});
