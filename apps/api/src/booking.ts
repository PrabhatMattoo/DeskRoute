/** Which times a caller can have, and what claiming, moving or giving one back does. The agent chooses the words. */
import type { AppointmentRow, Caller } from "./repositories/appointments.ts";
import {
  cancelAppointment,
  createAppointment,
  getAppointmentById,
  getCallersAppointment,
  listHeldBlocks,
  moveAppointment,
} from "./repositories/appointments.ts";
import {
  filterByBusy,
  generateCandidateSlots,
  isOpenOn,
  localDateIso,
  minutesFrom,
  withoutBlock,
  type PartOfDay,
  type Slot,
} from "./domain/scheduling.ts";
import type { Service } from "./domain/schemas.ts";
import { log } from "./log.ts";
import {
  fetchBusyRanges,
  type BusyRange,
  type OpenCalendar,
} from "./providers/calendar.ts";
import { getGoogleAccessToken } from "./providers/google-access.ts";
import { chosenCalendar, type Business } from "./repositories/businesses.ts";

/** How many times the agent reads out at once. More than three is hard to follow. */
const MAX_TIMES_OFFERED = 3;

/** How far ahead to search when the caller did not name a day. */
const DEFAULT_SEARCH_DAYS = 14;

/** Null while no calendar is chosen, or once Google no longer lets DeskRoute into it. */
export async function openCalendar(
  business: Business,
  choice = chosenCalendar(business),
): Promise<OpenCalendar | null> {
  if (!choice) return null;
  const token = await getGoogleAccessToken(business.ownerId, choice.accountId);
  return token ? { token, id: choice.calendarId } : null;
}

const blockOf = (row: AppointmentRow | null): BusyRange | null =>
  row?.blockStart && row.blockEnd ? { start: row.blockStart, end: row.blockEnd } : null;

/** When the owner is busy, apart from the appointment being moved. */
async function busyAround(
  calendar: OpenCalendar,
  from: Date,
  to: Date,
  moving: AppointmentRow | null,
): Promise<BusyRange[]> {
  const busy = await fetchBusyRanges(calendar, from, to);
  const own = blockOf(moving);
  return own ? withoutBlock(busy, own) : busy;
}

type AskedFor = {
  date: string | null;
  partOfDay: PartOfDay | null;
  /** On the clock where the business is, as "14:00". */
  time: string | null;
};

/** The nearest to the time asked for, or else the first ones, in the order they come. */
function pick(free: Slot[], time: string | null, timeZone: string): Slot[] {
  if (!time) return free.slice(0, MAX_TIMES_OFFERED);
  const distance = (slot: Slot) => minutesFrom(slot, time, timeZone);
  return free
    .toSorted((a, b) => distance(a) - distance(b))
    .slice(0, MAX_TIMES_OFFERED)
    .toSorted((a, b) => a.start.getTime() - b.start.getTime());
}

export async function findTimes(
  business: Business,
  service: Service,
  asked: AskedFor,
  moving: AppointmentRow | null = null,
  now = new Date(),
) {
  if (asked.date && asked.date < localDateIso(now, business.timezone)) {
    return { status: "past", closed: false, times: [] } as const;
  }
  const closed = asked.date !== null && !isOpenOn(business.businessHours, asked.date);
  const calendar = await openCalendar(business);
  if (!calendar) return { status: "no-calendar", closed, times: [] } as const;

  const candidates = generateCandidateSlots({
    hours: business.businessHours,
    policy: business,
    service,
    timeZone: business.timezone,
    now,
    fromDate: asked.date ?? undefined,
    // A closed day still wants an appointment, so the search carries on past it.
    days: asked.date && !closed ? 0 : DEFAULT_SEARCH_DAYS,
    partOfDay: asked.partOfDay,
  }).filter(({ start }) => start.getTime() !== moving?.startTime?.getTime());
  const [first] = candidates;
  const last = candidates.at(-1);
  if (!first || !last) return { status: "none-open", closed, times: [] } as const;

  // Both are asked, since they differ until a booking has reached Google.
  const window = [first.blockStart, last.blockEnd] as const;
  const busy = await Promise.all([
    busyAround(calendar, ...window, moving),
    listHeldBlocks(business.id, ...window, moving?.id),
  ]);
  const picked = pick(
    filterByBusy(candidates, busy.flat()),
    asked.time,
    business.timezone,
  );
  if (picked.length === 0) return { status: "full", closed, times: [] } as const;
  return {
    status: "offered",
    closed,
    times: picked.map(({ start }) => start),
    /** Null when no time was asked for. */
    isAskedTimeFree:
      asked.time &&
      picked.some((slot) => minutesFrom(slot, asked.time!, business.timezone) === 0),
  } as const;
}

/** The slot at a time already offered, without the minimum notice, which would refuse one from a few minutes ago. */
function slotAt(business: Business, service: Service, start: Date): Slot | undefined {
  return generateCandidateSlots({
    hours: business.businessHours,
    policy: { ...business, minNoticeMinutes: 0 },
    service,
    timeZone: business.timezone,
    now: new Date(),
    fromDate: localDateIso(start, business.timezone),
    days: 0,
  }).find((slot) => slot.start.getTime() === start.getTime());
}

/** The caller took a while to choose, so the calendar is read again. Null when it cannot be read. */
async function isStillFree(
  business: Business,
  slot: Slot,
  moving: AppointmentRow | null = null,
): Promise<boolean | null> {
  try {
    const calendar = await openCalendar(business);
    if (!calendar) return null;
    const busy = await busyAround(calendar, slot.blockStart, slot.blockEnd, moving);
    return filterByBusy([slot], busy).length > 0;
  } catch (err) {
    log.error({ err, businessId: business.id }, "Could not read the calendar");
    return null;
  }
}

const timesOf = (service: Service, slot: Slot) => ({
  serviceId: service.id,
  serviceName: service.name,
  startTime: slot.start,
  endTime: slot.end,
  blockStart: slot.blockStart,
  blockEnd: slot.blockEnd,
});

type BookingRequest = Caller & {
  id: string;
  service: Service;
  start: Date;
  callerId: string | null;
  callerName: string | null;
};

type BookingAnswer = "confirmed" | "requested" | "taken" | "not-offered";

export async function book(
  business: Business,
  { service, start, ...request }: BookingRequest,
): Promise<BookingAnswer> {
  // The agent makes the id, so a request sent again after a lost answer books once.
  const madeEarlier = async (): Promise<BookingAnswer | null> => {
    const row = await getAppointmentById(business.id, request.id);
    return row && (row.status === "cancelled" ? "not-offered" : row.status);
  };
  const earlier = await madeEarlier();
  if (earlier) return earlier;

  const slot = slotAt(business, service, start);
  if (!slot) return "not-offered";

  const appointment = { ...request, ...timesOf(service, slot) };
  const isFree = await isStillFree(business, slot);
  if (isFree === null) {
    await createAppointment(business.id, {
      ...appointment,
      blockStart: null,
      blockEnd: null,
      status: "requested",
    });
    return "requested";
  }

  const claimed =
    isFree &&
    (await createAppointment(business.id, { ...appointment, status: "confirmed" }));
  if (claimed) return "confirmed";
  // The same request may have arrived twice at once, and the other one made the booking.
  return (await madeEarlier()) ?? "taken";
}

type MoveAnswer = "moved" | "taken" | "not-offered" | "unreadable" | "unknown";

/** The old time is kept unless the new one is won. */
export async function move(
  business: Business,
  caller: Caller,
  appointmentId: string,
  { service, start }: { service: Service; start: Date },
): Promise<MoveAnswer> {
  const row = await getCallersAppointment(business.id, caller, appointmentId);
  if (!row || row.status === "cancelled") return "unknown";
  const slot = slotAt(business, service, start);
  if (!slot) return "not-offered";
  // Sent again after a lost answer.
  if (row.blockStart && row.startTime?.getTime() === start.getTime()) return "moved";

  const isFree = await isStillFree(business, slot, row);
  if (isFree === null) return "unreadable";
  const moved =
    isFree && (await moveAppointment(business.id, row.id, timesOf(service, slot)));
  return moved ? "moved" : "taken";
}

/** False when the caller has no such appointment. */
export async function cancel(
  business: Business,
  caller: Caller,
  appointmentId: string,
): Promise<boolean> {
  const row = await getCallersAppointment(business.id, caller, appointmentId);
  return row !== null && (await cancelAppointment(business.id, row.id)) !== null;
}
