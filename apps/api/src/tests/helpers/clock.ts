import { beforeEach, vi } from "vitest";

/** Stops the clock at ten in the morning in New York on Wednesday 7 October 2026, before each test of a file. */
export function stopClock(): void {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-10-07T14:00:00Z"), toFake: ["Date"] });
    return () => void vi.useRealTimers();
  });
}
