import { describe, it, expect } from "vitest";
import { periodStart } from "../domain/business-hours.ts";

describe("periodStart", () => {
  it("starts today at midnight where the agent is", () => {
    // 02:00 UTC on the 20th is still the evening of the 19th in New York.
    const now = new Date("2026-08-20T02:00:00Z");

    expect(periodStart("today", "America/New_York", now)).toEqual(
      new Date("2026-08-19T04:00:00Z"),
    );
  });
});
