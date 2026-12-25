import { auth, calendar as calendarApi } from "@googleapis/calendar";
import { z } from "zod";

/** What booking needs from Google: when the owner is busy, their calendars, and events on them. */
export const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.owned",
];

export type BusyRange = { start: Date; end: Date };

/** A calendar DeskRoute is allowed into right now. */
export type OpenCalendar = { token: string; id: string };

/** Well inside the time the agent waits for an answer, since a caller is listening to silence. */
const TIMEOUT_MS = 8_000;

function clientFor(token: string) {
  const access = new auth.OAuth2();
  access.setCredentials({ access_token: token });
  return calendarApi({
    version: "v3",
    auth: access,
    timeout: TIMEOUT_MS,
    fetchImplementation: (...request) => fetch(...request),
  });
}

/** The status Google refused with, or undefined when it gave no answer. */
const statusOf = (err: unknown) =>
  err instanceof Error && "status" in err ? err.status : undefined;

/** What Google answers when the owner has taken DeskRoute's access away. */
function accessEnded(err: unknown): boolean {
  if (statusOf(err) === 401) return true;
  // Google also answers 403 for a quota, or when the operator never enabled the Calendar API.
  if (statusOf(err) !== 403) return false;
  const response = err instanceof Error && "response" in err ? err.response : undefined;
  const data =
    response && typeof response === "object" && "data" in response ? response.data : null;
  return JSON.stringify(data).includes("insufficientPermissions");
}

/** Null when the account no longer lets DeskRoute in. Any other failure throws. */
export async function listOwnedCalendars(token: string) {
  try {
    const { data } = await clientFor(token).calendarList.list({ minAccessRole: "owner" });
    return (data.items ?? []).flatMap(({ id, summary, primary }) =>
      id ? [{ id, name: summary ?? id, primary: primary === true }] : [],
    );
  } catch (err) {
    if (accessEnded(err)) return null;
    throw err;
  }
}

/** Google says what is taken; `domain/scheduling.ts` says what exists. */
export async function fetchBusyRanges(
  calendar: OpenCalendar,
  from: Date,
  to: Date,
): Promise<BusyRange[]> {
  const { data } = await clientFor(calendar.token).freebusy.query({
    requestBody: {
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      items: [{ id: calendar.id }],
    },
  });
  const answer = data.calendars?.[calendar.id];
  // Google reports a calendar it could not read inside a 200, which would pass for an empty day.
  if (!answer || answer.errors?.length) {
    const reason = answer?.errors?.[0]?.reason ?? "no answer";
    throw new Error(`Google could not read calendar ${calendar.id}: ${reason}`);
  }
  return (answer.busy ?? []).flatMap(({ start, end }) =>
    start && end ? [{ start: new Date(start), end: new Date(end) }] : [],
  );
}

/** Google takes an id of our own, so writing one event twice never makes two. */
const eventIdOf = (appointmentId: string) => appointmentId.replaceAll("-", "");

const appointmentIdOf = (eventId: string) =>
  z
    .uuid()
    .safeParse(eventId.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"))
    .data;

/** Writes the event, or brings one already there up to date, even one that was deleted. */
export async function putCalendarEvent(
  calendar: OpenCalendar,
  appointmentId: string,
  event: {
    summary: string;
    description: string;
    start: Date;
    end: Date;
    timeZone: string;
  },
): Promise<void> {
  const { events } = clientFor(calendar.token);
  const eventId = eventIdOf(appointmentId);
  const requestBody = {
    status: "confirmed",
    summary: event.summary,
    start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
    end: { dateTime: event.end.toISOString(), timeZone: event.timeZone },
  };
  try {
    await events.insert({
      calendarId: calendar.id,
      requestBody: { ...requestBody, id: eventId, description: event.description },
    });
  } catch (err) {
    if (statusOf(err) !== 409) throw err;
    // Only what is ours, since the owner may have written a note in it.
    await events.patch({ calendarId: calendar.id, eventId, requestBody });
  }
}

/** An event that is gone already, or was never written, is as good as deleted. */
export async function deleteCalendarEvent(
  calendar: OpenCalendar,
  appointmentId: string,
): Promise<void> {
  try {
    await clientFor(calendar.token).events.delete({
      calendarId: calendar.id,
      eventId: eventIdOf(appointmentId),
    });
  } catch (err) {
    if (statusOf(err) !== 410 && statusOf(err) !== 404) throw err;
  }
}

/** An event of ours as the calendar has it now. Null times are an event that lasts whole days. */
export type CalendarChange = {
  appointmentId: string;
  isDeleted: boolean;
  start: Date | null;
  end: Date | null;
};

/** What happened to our events since the token was given out, and the token to ask with next. */
export async function listCalendarChanges(
  calendar: OpenCalendar,
  since: string | null,
): Promise<{ changes: CalendarChange[]; syncToken: string | null }> {
  const { events } = clientFor(calendar.token);
  const changes: CalendarChange[] = [];
  let pageToken: string | undefined;
  try {
    for (;;) {
      const { data } = await events.list({
        calendarId: calendar.id,
        // The owner's other events are theirs, so nothing about them is asked for but the time.
        fields: "items(id,status,start,end),nextPageToken,nextSyncToken",
        maxResults: 2_500,
        showDeleted: true,
        pageToken,
        ...(since ? { syncToken: since } : { timeMin: new Date().toISOString() }),
      });
      for (const { id, status, start, end } of data.items ?? []) {
        const appointmentId = appointmentIdOf(id ?? "");
        if (!appointmentId) continue;
        changes.push({
          appointmentId,
          isDeleted: status === "cancelled",
          start: start?.dateTime ? new Date(start.dateTime) : null,
          end: end?.dateTime ? new Date(end.dateTime) : null,
        });
      }
      if (!data.nextPageToken) return { changes, syncToken: data.nextSyncToken ?? null };
      pageToken = data.nextPageToken;
    }
  } catch (err) {
    // Google forgets a token after a while, and asks for everything to be read again.
    if (since && statusOf(err) === 410) return listCalendarChanges(calendar, null);
    throw err;
  }
}
