import { describe, it, expect } from "vitest";
import type { BookingPolicy, BusinessHours, Service } from "../domain/schemas.ts";
import {
  addDays,
  describeAppointmentWindow,
  filterByBusy,
  generateCandidateSlots,
  intervalsForDate,
  type Slot,
} from "../domain/scheduling.ts";

const NY = "America/New_York";

const hours = (overrides: Partial<BusinessHours> = {}): BusinessHours => ({
  weekly: {
    mon: [{ start: "09:00", end: "17:00" }],
    tue: [{ start: "09:00", end: "17:00" }],
    wed: [{ start: "09:00", end: "17:00" }],
    thu: [{ start: "09:00", end: "17:00" }],
    fri: [{ start: "09:00", end: "17:00" }],
    sat: [],
    sun: [],
  },
  exceptions: [],
  ...overrides,
});

const policy = (overrides: Partial<BookingPolicy> = {}): BookingPolicy => ({
  minNoticeMinutes: 30,
  maxAdvanceDays: 60,
  ...overrides,
});

const service = (overrides: Partial<Service> = {}): Service => ({
  id: "svc-1",
  name: "Haircut",
  price: "$45",
  durationMinutes: 30,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  requiredResources: [],
  ...overrides,
});

/** Wednesday 19 August 2026, 08:00 in New York (12:00 UTC). */
const WED_8AM_NY = new Date("2026-08-19T12:00:00Z");

const at = (slotStart: Date) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: NY,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(slotStart);

describe("intervalsForDate", () => {
  it("lets an exception open a normally closed day", () => {
    const withSaturday = hours({
      exceptions: [{ date: "2026-08-22", intervals: [{ start: "10:00", end: "14:00" }] }],
    });
    expect(intervalsForDate(withSaturday, "2026-08-22")).toEqual([
      { start: "10:00", end: "14:00" },
    ]);
  });
});

describe("generateCandidateSlots", () => {
  const generate = (input: Partial<Parameters<typeof generateCandidateSlots>[0]> = {}) =>
    generateCandidateSlots({
      hours: hours(),
      policy: policy(),
      service: service(),
      timeZone: NY,
      now: WED_8AM_NY,
      days: 0,
      ...input,
    });

  it("starts at opening time and ends so the appointment finishes by closing", () => {
    const slots = generate();
    expect(at(slots[0]!.start)).toBe("09:00");
    expect(at(slots.at(-1)!.start)).toBe("16:30");
  });

  it("returns nothing on a holiday exception", () => {
    const withHoliday = hours({
      exceptions: [{ date: "2026-08-19", intervals: [], label: "Closed" }],
    });
    expect(generate({ hours: withHoliday })).toEqual([]);
  });

  /** Hours are kept as the clock on the wall, so nine stays nine when the clocks change. */
  it("opens at the same local time on both sides of a clock change", () => {
    const firstOn = (fromDate: string) =>
      generate({
        fromDate,
        now: new Date("2026-03-01T12:00:00Z"),
      })[0]!.start.toISOString();
    expect(firstOn("2026-03-06")).toBe("2026-03-06T14:00:00.000Z");
    expect(firstOn("2026-03-09")).toBe("2026-03-09T13:00:00.000Z");
  });

  it("respects a lunch closure as a real gap", () => {
    const withLunch = hours({
      weekly: {
        ...hours().weekly,
        wed: [
          { start: "09:00", end: "13:00" },
          { start: "14:00", end: "18:00" },
        ],
      },
    });

    const times = generate({ hours: withLunch }).map((s) => at(s.start));
    expect(times).toContain("12:30");
    expect(times).toContain("14:00");
    // Nothing may start inside the closure, nor run past its start.
    expect(times).not.toContain("13:00");
    expect(times).not.toContain("12:45");
  });

  it("stops earlier in the day for a longer service", () => {
    const short = generate({ service: service({ durationMinutes: 30 }) });
    const long = generate({ service: service({ durationMinutes: 120 }) });

    expect(at(short.at(-1)!.start)).toBe("16:30");
    expect(at(long.at(-1)!.start)).toBe("15:00");
  });

  it("drops setup time at the open, rather than moving it before you open", () => {
    // Setup protects the appointment before this one, and the first of the day
    // has nothing behind it.
    const padded = generate({
      service: service({ bufferBeforeMinutes: 10, bufferAfterMinutes: 15 }),
    });

    expect(at(padded[0]!.start)).toBe("09:00");
    expect(at(padded[0]!.blockStart)).toBe("09:00");
    expect(at(padded[0]!.blockEnd)).toBe("09:45");
  });

  it("drops cleanup time at the close, so the last appointment reaches closing", () => {
    // The appointment may end at close; the clearing up is not held on a calendar
    // the business has shut.
    const padded = generate({
      service: service({ bufferAfterMinutes: 15 }),
    });

    const last = padded.filter((s) => s.dateIso === "2026-08-19").at(-1)!;
    expect(at(last.start)).toBe("16:30");
    expect(at(last.end)).toBe("17:00");
    expect(at(last.blockEnd)).toBe("17:00");
  });

  it("keeps both paddings on a slot in the middle of the day", () => {
    const padded = generate({
      service: service({ bufferBeforeMinutes: 10, bufferAfterMinutes: 15 }),
    });

    const noon = padded.find((s) => at(s.start) === "12:00")!;
    expect(at(noon.blockStart)).toBe("11:50");
    expect(at(noon.blockEnd)).toBe("12:45");
  });

  it("treats each interval's own edges, not just the first and last of the day", () => {
    // A lunch split has four edges, not two. Reopening at 14:00 is as much an
    // open as 09:00 is, and 13:00 is as much a close as 18:00.
    const withLunch = hours({
      weekly: {
        ...hours().weekly,
        wed: [
          { start: "09:00", end: "13:00" },
          { start: "14:00", end: "18:00" },
        ],
      },
    });

    const padded = generate({
      hours: withLunch,
      service: service({ bufferBeforeMinutes: 10, bufferAfterMinutes: 15 }),
    }).filter((s) => s.dateIso === "2026-08-19");

    const reopen = padded.find((s) => at(s.start) === "14:00")!;
    expect(at(reopen.blockStart)).toBe("14:00");

    const beforeLunch = padded.filter((s) => at(s.start) < "13:00").at(-1)!;
    expect(at(beforeLunch.start)).toBe("12:30");
    expect(at(beforeLunch.blockEnd)).toBe("13:00");
  });

  it("offers appointment times on the grid, not wherever the padding pushed them", () => {
    // The loop walks appointment starts. Walking block starts instead offers
    // 09:10, 09:25, 09:40 — quarter past the wrong hour, every time.
    const padded = generate({
      service: service({ bufferBeforeMinutes: 10 }),
    })
      .filter((s) => s.dateIso === "2026-08-19")
      .slice(0, 3)
      .map((s) => at(s.start));

    expect(padded).toEqual(["09:00", "09:15", "09:30"]);
  });

  it("honours the minimum notice", () => {
    // 10:00 in New York, 45 minutes' notice — 10:30 is too soon, 10:45 is fine.
    const slots = generate({
      now: new Date("2026-08-19T14:00:00Z"),
      policy: policy({ minNoticeMinutes: 45 }),
    });

    expect(at(slots[0]!.start)).toBe("10:45");
  });

  it("never searches past the booking window", () => {
    const slots = generate({ days: 365, policy: policy({ maxAdvanceDays: 2 }) });
    const lastDate = slots.at(-1)!.dateIso;

    expect(lastDate <= addDays("2026-08-19", 2)).toBe(true);
  });

  it("filters to a part of the day when the caller asked for one", () => {
    const times = generate({ partOfDay: "morning" }).map((s) => at(s.start));
    expect(times.every((t) => t < "12:00")).toBe(true);
    expect(times.length).toBeGreaterThan(0);
  });

  it("skips a closed day and finds the next open one", () => {
    // Asked about Sunday; Monday is the answer.
    const slots = generate({ fromDate: "2026-08-23", days: 2 });
    expect(slots[0]!.dateIso).toBe("2026-08-24");
  });
});

describe("filterByBusy", () => {
  const slots = generateCandidateSlots({
    hours: hours(),
    policy: policy(),
    service: service({ bufferAfterMinutes: 15 }),
    timeZone: NY,
    now: WED_8AM_NY,
    days: 0,
  });

  it("removes a slot overlapping a busy period", () => {
    const busy = [
      {
        start: new Date("2026-08-19T14:00:00Z"), // 10:00 NY
        end: new Date("2026-08-19T15:00:00Z"), // 11:00 NY
      },
    ];

    const times = filterByBusy(slots, busy).map((s) => at(s.start));
    expect(times).not.toContain("10:00");
    expect(times).not.toContain("10:30");
    expect(times).toContain("11:00");
  });

  it("counts cleanup time as a conflict, not just the appointment", () => {
    // Busy 11:00–11:10 NY. A 10:30 appointment ends at 11:00 but its 15 minutes
    // of cleanup run to 11:15, so it genuinely collides.
    const busy = [
      {
        start: new Date("2026-08-19T15:00:00Z"),
        end: new Date("2026-08-19T15:10:00Z"),
      },
    ];

    expect(filterByBusy(slots, busy).map((s) => at(s.start))).not.toContain("10:30");
  });

  it("allows a slot that ends exactly when a busy period starts", () => {
    const noPadding = generateCandidateSlots({
      hours: hours(),
      policy: policy(),
      service: service(),
      timeZone: NY,
      now: WED_8AM_NY,
      days: 0,
    });

    const busy = [
      {
        start: new Date("2026-08-19T15:00:00Z"), // 11:00 NY
        end: new Date("2026-08-19T16:00:00Z"),
      },
    ];

    // 10:30–11:00 touches the busy period without overlapping it.
    expect(filterByBusy(noPadding, busy).map((s) => at(s.start))).toContain("10:30");
  });
});

describe("describeAppointmentWindow", () => {
  const NY = "America/New_York";

  it("states the appointment window, not the padded block", () => {
    // The event spans 9:00–9:40 (30min haircut + 10min cleanup). The title must
    // say what was booked, which is 9:00–9:30.
    const slot: Slot = {
      start: new Date("2026-08-31T13:00:00Z"),
      end: new Date("2026-08-31T13:30:00Z"),
      blockStart: new Date("2026-08-31T13:00:00Z"),
      blockEnd: new Date("2026-08-31T13:40:00Z"),
      dateIso: "2026-08-31",
    };
    expect(describeAppointmentWindow(slot, NY)).toBe("9:00–9:30 AM");
  });

  it("says the meridiem twice when the window crosses noon", () => {
    const slot: Slot = {
      start: new Date("2026-08-31T15:30:00Z"), // 11:30 AM NY
      end: new Date("2026-08-31T16:30:00Z"), // 12:30 PM NY
      blockStart: new Date("2026-08-31T15:30:00Z"),
      blockEnd: new Date("2026-08-31T16:30:00Z"),
      dateIso: "2026-08-31",
    };
    expect(describeAppointmentWindow(slot, NY)).toBe("11:30 AM–12:30 PM");
  });
});
