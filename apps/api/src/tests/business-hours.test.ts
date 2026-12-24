import { describe, expect, it } from "vitest";
import { isAfterHours, periodStart } from "../domain/business-hours.ts";
import { DEFAULT_BUSINESS_HOURS } from "../domain/schemas.ts";

const NEW_YORK = "America/New_York";

describe("periodStart", () => {
  it("starts today at midnight where the business is", () => {
    // 02:00 UTC on the 20th is still the evening of the 19th in New York.
    expect(periodStart("today", NEW_YORK, new Date("2026-08-20T02:00:00Z"))).toEqual(
      new Date("2026-08-19T04:00:00Z"),
    );
  });
});

/** Nine to five on weekdays, unless a date says otherwise. */
describe("isAfterHours", () => {
  const closedOnWednesday = {
    ...DEFAULT_BUSINESS_HOURS,
    exceptions: [{ date: "2026-08-19", intervals: [] }],
  };

  it.each([
    ["open at 9:00 in New York", "2026-08-19T13:00:00Z", NEW_YORK, false],
    [
      "the same moment is 8:00 in Chicago",
      "2026-08-19T13:00:00Z",
      "America/Chicago",
      true,
    ],
    ["the last minute", "2026-08-19T20:59:00Z", NEW_YORK, false],
    ["closing time", "2026-08-19T21:00:00Z", NEW_YORK, true],
    ["a Saturday", "2026-08-22T16:00:00Z", NEW_YORK, true],
  ])("%s", (_name, started, timeZone, expected) => {
    expect(isAfterHours(new Date(started), DEFAULT_BUSINESS_HOURS, timeZone)).toBe(
      expected,
    );
  });

  it("counts a holiday as shut", () => {
    expect(
      isAfterHours(new Date("2026-08-19T14:00:00Z"), closedOnWednesday, NEW_YORK),
    ).toBe(true);
  });
});
