import { describe, expect, it } from "vitest";
import { buildGreeting } from "../domain/disclosure.ts";

describe("buildGreeting", () => {
  it("says it is an AI before the owner's words, and that it records only when it does", () => {
    const recorded = buildGreeting("Hi!", true);
    const notRecorded = buildGreeting("Hi!", false);

    expect(recorded.text).toMatch(/AI assistant.*recorded.*Hi!$/);
    expect(notRecorded.text).toMatch(/AI assistant.*Hi!$/);
    expect(notRecorded.text).not.toContain("record");
  });

  /** Rows already written name these wordings, so changing one means a new id. */
  it("stamps each wording with the id that calls already carry", () => {
    expect(buildGreeting("", true)).toEqual({
      text: "Just so you know, you're speaking with an AI assistant, and this call is recorded.",
      version: "2026-08-v1",
    });
    expect(buildGreeting("", false)).toEqual({
      text: "Just so you know, you're speaking with an AI assistant.",
      version: "2026-08-norec-v1",
    });
  });
});
