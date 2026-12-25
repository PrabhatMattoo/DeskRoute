/** Keeps Google Calendar and our appointments the same, whichever of the two was changed. */
import { openCalendar } from "./booking.ts";
import { describeAppointmentWindow } from "./domain/scheduling.ts";
import { log } from "./log.ts";
import {
  deleteCalendarEvent,
  listCalendarChanges,
  putCalendarEvent,
  type CalendarChange,
} from "./providers/calendar.ts";
import type { AppointmentJob } from "./queue.ts";
import {
  cancelAppointment,
  getAppointmentById,
  markWritten,
  moveAppointment,
  type AppointmentRow,
} from "./repositories/appointments.ts";
import {
  getBusinessById,
  listBusinessesWithCalendar,
  saveSyncToken,
  type Business,
} from "./repositories/businesses.ts";

function eventFor(business: Business, row: AppointmentRow, start: Date, end: Date) {
  // An event moved onto another one holds no block of its own.
  const block = { start: row.blockStart ?? start, end: row.blockEnd ?? end };
  const isPadded = block.start < start || block.end > end;
  const caller = row.callerName ?? row.callerPhone ?? "name not given";
  return {
    ...block,
    // Google shows the event in the viewer's own zone, and it spans the padded block.
    summary: `${row.serviceName} ${describeAppointmentWindow({ start, end }, business.timezone)} — ${caller}`,
    description: `Booked by the AI receptionist${isPadded ? ", with setup and cleanup time" : ""}`,
    timeZone: business.timezone,
  };
}

/** Makes Google match the appointment as it is now, so a job that runs twice or late does no harm. */
export async function writeAppointment({
  businessId,
  appointmentId,
  leaving,
}: AppointmentJob): Promise<void> {
  const business = await getBusinessById(businessId);
  const row = await getAppointmentById(businessId, appointmentId);
  // Choosing a calendar writes every appointment still to come.
  if (!row || !business?.calendarAccountId) return;

  const calendar = await openCalendar(business);
  if (!calendar) throw new Error(`calendar of business ${businessId} is closed to us`);

  if (row.status === "cancelled") await deleteCalendarEvent(calendar, row.id);
  if (row.status === "confirmed" && row.startTime && row.endTime) {
    await putCalendarEvent(
      calendar,
      row.id,
      eventFor(business, row, row.startTime, row.endTime),
    );
    await markWritten(row);
  }

  const before = leaving && (await openCalendar(business, leaving));
  if (before) await deleteCalendarEvent(before, row.id);
}

/** Moves the appointment inside its padding to where the owner put the event. */
async function follow(
  business: Business,
  row: AppointmentRow,
  block: { start: Date; end: Date },
): Promise<void> {
  const { startTime, endTime, blockStart, blockEnd } = row;
  if (!startTime || !endTime) return;
  const setupMs = blockStart ? startTime.getTime() - blockStart.getTime() : 0;
  const cleanupMs = blockEnd ? blockEnd.getTime() - endTime.getTime() : 0;
  const start = new Date(block.start.getTime() + setupMs);
  const end = new Date(block.end.getTime() - cleanupMs);
  // An event made shorter than its padding is all appointment.
  const inside = start < end ? { start, end } : block;

  const times = {
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    startTime: inside.start,
    endTime: inside.end,
  };
  const moved = await moveAppointment(business.id, row.id, {
    ...times,
    blockStart: block.start,
    blockEnd: block.end,
  });
  if (moved) return;
  // The owner put it on top of another one, which already holds that time.
  await moveAppointment(business.id, row.id, {
    ...times,
    blockStart: null,
    blockEnd: null,
  });
}

async function applyChange(business: Business, change: CalendarChange): Promise<void> {
  const row = await getAppointmentById(business.id, change.appointmentId);
  // A row still to be written is newer than what Google has.
  if (row?.status !== "confirmed" || !row.calendarWrittenAt) return;
  if (!row.startTime || !row.endTime || row.endTime < new Date()) return;

  if (change.isDeleted) {
    await cancelAppointment(business.id, row.id);
    return;
  }
  const { start, end } = change;
  if (!start || !end) return;
  const from = row.blockStart ?? row.startTime;
  const to = row.blockEnd ?? row.endTime;
  const isUnmoved = start.getTime() === from.getTime() && end.getTime() === to.getTime();
  if (!isUnmoved) await follow(business, row, { start, end });
}

/** Asks every calendar what the owner moved or deleted since the last look. */
export async function syncCalendars(): Promise<void> {
  for (const business of await listBusinessesWithCalendar()) {
    try {
      const calendar = await openCalendar(business);
      if (!calendar) continue;
      const { changes, syncToken } = await listCalendarChanges(
        calendar,
        business.calendarSyncToken,
      );
      for (const change of changes) await applyChange(business, change);
      if (syncToken) await saveSyncToken(business, syncToken);
    } catch (err) {
      log.warn({ err, businessId: business.id }, "Could not look for calendar changes");
    }
  }
}
