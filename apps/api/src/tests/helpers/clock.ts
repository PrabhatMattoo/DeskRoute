import { beforeEach, vi } from "vitest";

/** Ten to eleven in New York the day after the stopped clock, with a quarter of an hour of cleanup. */
export const TEN_TO_ELEVEN = {
  startTime: new Date("2026-10-08T14:00:00Z"),
  endTime: new Date("2026-10-08T15:00:00Z"),
  blockStart: new Date("2026-10-08T14:00:00Z"),
  blockEnd: new Date("2026-10-08T15:15:00Z"),
};

/** Stops the clock at ten in the morning in New York on Wednesday 7 October 2026, before each test of a file. */
export function stopClock(): void {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-10-07T14:00:00Z"), toFake: ["Date"] });
    return () => void vi.useRealTimers();
  });
}
