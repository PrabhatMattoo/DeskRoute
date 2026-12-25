import { Temporal } from "temporal-polyfill";
import type { BusyRange } from "../providers/calendar.ts";
import { toMinutes, WEEKDAYS } from "./schemas.ts";
import type {
  BookingPolicy,
  BusinessHours,
  Service,
  TimeInterval,
  Weekday,
} from "./schemas.ts";

/**
 * Which times exist, from the opening hours, the service length and the booking
 * policy. No database, no network, and the clock only through an explicit `now`.
 */

/** Slot starts land on this grid. Fifteen minutes reads naturally out loud. */
const GRID_MINUTES = 15;

const MINUTE_MS = 60_000;

export type Slot = {
  /** When the caller's appointment starts. */
  start: Date;
  /** When it ends. Excludes padding. */
  end: Date;
  /** Padding included — what the calendar must actually hold. */
  blockStart: Date;
  blockEnd: Date;
  /** Local calendar date, "YYYY-MM-DD". */
  dateIso: string;
};

export type PartOfDay = "morning" | "afternoon" | "evening";

const inZone = (instant: Date, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(instant.getTime()).toZonedDateTimeISO(timeZone);

/** "2026-08-19" + "09:00" in a zone to the instant it names. */
export function zonedWallClockToUtc(
  dateIso: string,
  hhmm: string,
  timeZone: string,
): Date {
  const local = Temporal.PlainDateTime.from(`${dateIso}T${hhmm}`);
  return new Date(local.toZonedDateTime(timeZone).epochMilliseconds);
}

/** The local calendar date of an instant, "YYYY-MM-DD". */
export function localDateIso(instant: Date, timeZone: string): string {
  return inZone(instant, timeZone).toPlainDate().toString();
}

export function addDays(dateIso: string, days: number): string {
  return Temporal.PlainDate.from(dateIso).add({ days }).toString();
}

/** Temporal counts the days of a week from Monday. */
function weekdayOf(dateIso: string): Weekday {
  return WEEKDAYS[Temporal.PlainDate.from(dateIso).dayOfWeek - 1]!;
}

/** An exception replaces the weekly pattern outright, which is what makes a
 *  closed day expressible. */
export function intervalsForDate(hours: BusinessHours, dateIso: string): TimeInterval[] {
  const exception = hours.exceptions.find((e) => e.date === dateIso);
  if (exception) return exception.intervals;
  return hours.weekly[weekdayOf(dateIso)];
}

export function isOpenOn(hours: BusinessHours, dateIso: string): boolean {
  return intervalsForDate(hours, dateIso).length > 0;
}

const PART_OF_DAY_RANGES: Record<PartOfDay, [number, number]> = {
  morning: [0, 12],
  afternoon: [12, 17],
  evening: [17, 24],
};

export type GenerateSlotsInput = {
  hours: BusinessHours;
  policy: BookingPolicy;
  service: Pick<
    Service,
    "durationMinutes" | "bufferBeforeMinutes" | "bufferAfterMinutes"
  >;
  timeZone: string;
  now: Date;
  /** Local date to start searching from. Defaults to today. */
  fromDate?: string;
  /** How many days to walk. Clamped by the policy's maximum. */
  days?: number;
  partOfDay?: PartOfDay | null;
};

/**
 * The grid walks appointment starts, so quoted times land on the quarter hour.
 * Extra time is dropped at the edges of an opening period.
 */
export function generateCandidateSlots({
  hours,
  policy,
  service,
  timeZone,
  now,
  fromDate,
  days,
  partOfDay,
}: GenerateSlotsInput): Slot[] {
  const durationMs = service.durationMinutes * MINUTE_MS;
  if (durationMs <= 0) return [];

  const today = localDateIso(now, timeZone);
  const start = fromDate && fromDate > today ? fromDate : today;

  // Never search past the booking window, however many days were asked for.
  const lastAllowed = addDays(today, policy.maxAdvanceDays);
  const window = days ?? policy.maxAdvanceDays;

  const earliest = new Date(now.getTime() + policy.minNoticeMinutes * MINUTE_MS);
  const slots: Slot[] = [];

  for (let offset = 0; offset <= window; offset++) {
    const dateIso = addDays(start, offset);
    if (dateIso > lastAllowed) break;

    for (const interval of intervalsForDate(hours, dateIso)) {
      const opens = zonedWallClockToUtc(dateIso, interval.start, timeZone);
      const closes = zonedWallClockToUtc(dateIso, interval.end, timeZone);

      for (
        let startMs = opens.getTime();
        startMs + durationMs <= closes.getTime();
        startMs += GRID_MINUTES * MINUTE_MS
      ) {
        const appointmentStart = new Date(startMs);
        const endMs = startMs + durationMs;

        // Too soon: not because the calendar is busy, but because a person needs
        // warning. See BookingPolicy.
        if (appointmentStart < earliest) continue;

        if (partOfDay) {
          const [from, to] = PART_OF_DAY_RANGES[partOfDay];
          const hour = inZone(appointmentStart, timeZone).hour;
          if (hour < from || hour >= to) continue;
        }

        // Clamped to the interval, which is what drops the padding at an edge
        // rather than spilling it outside the hours the business keeps.
        const blockStart = Math.max(
          opens.getTime(),
          startMs - service.bufferBeforeMinutes * MINUTE_MS,
        );
        const blockEnd = Math.min(
          closes.getTime(),
          endMs + service.bufferAfterMinutes * MINUTE_MS,
        );

        slots.push({
          start: appointmentStart,
          end: new Date(endMs),
          blockStart: new Date(blockStart),
          blockEnd: new Date(blockEnd),
          dateIso,
        });
      }
    }
  }

  return slots;
}

/** Compares the padded block, not the appointment: cleanup is a real conflict. */
export function filterByBusy(slots: Slot[], busy: BusyRange[]): Slot[] {
  return slots.filter((slot) =>
    busy.every(
      (b) =>
        slot.blockStart.getTime() >= b.end.getTime() ||
        slot.blockEnd.getTime() <= b.start.getTime(),
    ),
  );
}

function minuteOfDay(instant: Date, timeZone: string): number {
  const { hour, minute } = inZone(instant, timeZone);
  return hour * 60 + minute;
}

/** How far a slot is from a time on the clock, whatever its day. */
export function minutesFrom(slot: Slot, hhmm: string, timeZone: string): number {
  return Math.abs(minuteOfDay(slot.start, timeZone) - toMinutes(hhmm));
}

/** What stays busy once an appointment gives its own time back, which Google may have joined to its neighbours. */
export function withoutBlock(busy: BusyRange[], own: BusyRange): BusyRange[] {
  const earlier = (a: Date, b: Date) => (a < b ? a : b);
  const later = (a: Date, b: Date) => (a > b ? a : b);
  return busy
    .flatMap(({ start, end }) => [
      { start, end: earlier(end, own.start) },
      { start: later(start, own.end), end },
    ])
    .filter(({ start, end }) => start < end);
}

/**
 * The appointment's own window in the business's timezone. The event spans the
 * padded block and Google renders it in the viewer's zone, so the title says both.
 */
export function describeAppointmentWindow(
  slot: Pick<Slot, "start" | "end">,
  timeZone: string,
): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  // The meridiem is said once, at the end, unless the window crosses noon.
  const start = fmt.format(slot.start);
  const end = fmt.format(slot.end);
  const [startClock, startMeridiem] = start.split(" ");
  const [, endMeridiem] = end.split(" ");
  return startMeridiem === endMeridiem ? `${startClock}–${end}` : `${start}–${end}`;
}
