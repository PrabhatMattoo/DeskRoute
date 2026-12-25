import { auth, calendar as calendarApi } from "@googleapis/calendar";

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

export async function createCalendarEvent(
  calendar: OpenCalendar,
  event: {
    summary: string;
    description: string;
    start: Date;
    end: Date;
    timeZone: string;
  },
): Promise<string> {
  const { data } = await clientFor(calendar.token).events.insert({
    calendarId: calendar.id,
    requestBody: {
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
      end: { dateTime: event.end.toISOString(), timeZone: event.timeZone },
    },
  });
  if (!data.id) throw new Error("Google created an event without an id");
  return data.id;
}

/** An event the owner has already deleted is as good as deleted. */
export async function deleteCalendarEvent(
  calendar: OpenCalendar,
  eventId: string,
): Promise<void> {
  try {
    await clientFor(calendar.token).events.delete({ calendarId: calendar.id, eventId });
  } catch (err) {
    if (statusOf(err) === 410) return;
    throw err;
  }
}
