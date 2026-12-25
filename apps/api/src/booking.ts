/** Which times a caller can have, and what claiming one does. The agent chooses the words for each answer. */
import type { AppointmentRow } from "./repositories/appointments.ts";
import {
  attachExternalEvent,
  cancelAppointment,
  createAppointment,
  getAppointmentById,
  listHeldBlocks,
  releaseToRequested,
} from "./repositories/appointments.ts";
import {
  describeAppointmentWindow,
  filterByBusy,
  generateCandidateSlots,
  isOpenOn,
  localDateIso,
  type PartOfDay,
} from "./domain/scheduling.ts";
import type { Service } from "./domain/schemas.ts";
import { log } from "./log.ts";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchBusyRanges,
  type OpenCalendar,
} from "./providers/calendar.ts";
import { getGoogleAccessToken } from "./providers/google-access.ts";
import type { Business } from "./repositories/businesses.ts";

/** How many times the agent reads out at once. More than three is hard to follow. */
const MAX_TIMES_OFFERED = 3;

/** How far ahead to search when the caller did not name a day. */
const DEFAULT_SEARCH_DAYS = 14;

/** Null while no calendar is chosen, or once Google no longer lets DeskRoute into it. */
async function openCalendar(business: Business): Promise<OpenCalendar | null> {
  const { ownerId, calendarAccountId, calendarExternalId } = business;
  if (!calendarAccountId || !calendarExternalId) return null;
  const token = await getGoogleAccessToken(ownerId, calendarAccountId);
  return token ? { token, id: calendarExternalId } : null;
}

export async function findTimes(
  business: Business,
  service: Service,
  asked: { date: string | null; partOfDay: PartOfDay | null },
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
  });
  const [first] = candidates;
  const last = candidates.at(-1);
  if (!first || !last) return { status: "none-open", closed, times: [] } as const;

  // Both are asked, since a time is offered only when both would let it be booked. They differ
  // while Google catches up with a booking, and after the owner deletes an event by hand.
  const window = [first.blockStart, last.blockEnd] as const;
  const busy = await Promise.all([
    fetchBusyRanges(calendar, ...window),
    listHeldBlocks(business.id, ...window),
  ]);
  const times = filterByBusy(candidates, busy.flat())
    .slice(0, MAX_TIMES_OFFERED)
    .map((slot) => slot.start);
  return { status: times.length > 0 ? "offered" : "full", closed, times } as const;
}

type BookingRequest = {
  id: string;
  service: Service;
  start: Date;
  callerId: string | null;
  callerPhone: string | null;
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

  // Without the minimum notice, which would refuse a time offered a few minutes ago.
  const slot = generateCandidateSlots({
    hours: business.businessHours,
    policy: { ...business, minNoticeMinutes: 0 },
    service,
    timeZone: business.timezone,
    now: new Date(),
    fromDate: localDateIso(start, business.timezone),
    days: 0,
  }).find((candidate) => candidate.start.getTime() === start.getTime());
  if (!slot) return "not-offered";

  const appointment = {
    ...request,
    serviceId: service.id,
    serviceName: service.name,
    startTime: slot.start,
    endTime: slot.end,
  };
  const saveRequest = async (): Promise<BookingAnswer> => {
    await createAppointment(business.id, {
      ...appointment,
      blockStart: null,
      blockEnd: null,
      status: "requested",
    });
    return "requested";
  };

  const calendar = await openCalendar(business);
  if (!calendar) return saveRequest();

  // The caller took a while to choose, so the calendar is read again.
  let free: boolean;
  try {
    const busy = await fetchBusyRanges(calendar, slot.blockStart, slot.blockEnd);
    free = filterByBusy([slot], busy).length > 0;
  } catch (err) {
    log.error({ err, businessId: business.id }, "Could not read the calendar");
    return saveRequest();
  }

  // The row is claimed before the event is written, since a claim can be refused and an event cannot.
  const claimed =
    free &&
    (await createAppointment(business.id, {
      ...appointment,
      blockStart: slot.blockStart,
      blockEnd: slot.blockEnd,
      status: "confirmed",
    }));
  // The same request may have arrived twice at once, and the other one made the booking.
  if (!claimed) return (await madeEarlier()) ?? "taken";

  try {
    const padded = service.bufferBeforeMinutes > 0 || service.bufferAfterMinutes > 0;
    const eventId = await createCalendarEvent(calendar, {
      // Google shows the event in the viewer's own zone, and it spans the padded block.
      summary: `${service.name} ${describeAppointmentWindow(slot, business.timezone)} — ${
        request.callerName ?? request.callerPhone ?? "name not given"
      }`,
      start: slot.blockStart,
      end: slot.blockEnd,
      timeZone: business.timezone,
      description: `Booked by the AI receptionist${padded ? ", with setup and cleanup time" : ""}`,
    });
    await attachExternalEvent(business.id, claimed.id, eventId);
    return "confirmed";
  } catch (err) {
    log.error({ err, businessId: business.id }, "Could not write the calendar event");
    await releaseToRequested(business.id, claimed.id);
    return "requested";
  }
}

export async function cancel(
  business: Business,
  appointmentId: string,
): Promise<AppointmentRow | null> {
  const cancelled = await cancelAppointment(business.id, appointmentId);
  if (!cancelled?.externalEventId) return cancelled;

  try {
    const calendar = await openCalendar(business);
    if (calendar) {
      await deleteCalendarEvent(calendar, cancelled.externalEventId);
    }
  } catch (err) {
    log.error({ err, businessId: business.id }, "Could not delete the calendar event");
  }
  return cancelled;
}
