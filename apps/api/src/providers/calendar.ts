/** What booking needs from Google: when the owner is busy, their calendars, and events on them. */
export const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.owned",
];

const GOOGLE_CALENDAR_BASE = "https://www.googleapis.com/calendar/v3";

export type BusyRange = { start: Date; end: Date };

/** A calendar the account owns. */
export type OwnedCalendar = { id: string; name: string; primary: boolean };

/** What Google answers when the owner has taken DeskRoute's access away. */
async function accessEnded(res: Response): Promise<boolean> {
  if (res.status === 401) return true;
  if (res.status !== 403) return false;
  // Google also answers 403 for a quota, or when the operator never enabled the Calendar API.
  return (await res.clone().text()).includes("insufficientPermissions");
}

/** Null when the account no longer lets DeskRoute in. Any other failure throws. */
export async function listOwnedCalendars(
  accessToken: string,
): Promise<OwnedCalendar[] | null> {
  const res = await fetch(
    `${GOOGLE_CALENDAR_BASE}/users/me/calendarList?minAccessRole=owner`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );

  if (await accessEnded(res)) return null;

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`[calendar] calendarList failed: ${res.status} ${body}`);
  }

  const data = (await res.json()) as {
    items?: Array<{ id: string; summary?: string; primary?: boolean }>;
  };

  return (data.items ?? []).map((item) => ({
    id: item.id,
    name: item.summary ?? item.id,
    primary: item.primary === true,
  }));
}

/** Only a fetch. Google says what is taken; `domain/scheduling.ts` says what exists. */
export async function fetchBusyRanges(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<BusyRange[]> {
  const res = await fetch(`${GOOGLE_CALENDAR_BASE}/freeBusy`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      timeMin: timeMinIso,
      timeMax: timeMaxIso,
      items: [{ id: calendarId }],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`[calendar] freeBusy failed: ${res.status} ${body}`);
  }

  const data = (await res.json()) as {
    calendars: Record<string, { busy: { start: string; end: string }[] }>;
  };

  return (data.calendars[calendarId]?.busy ?? []).map((b) => ({
    start: new Date(b.start),
    end: new Date(b.end),
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: {
    summary: string;
    /** The padded block: freeBusy would report bare setup and cleanup as free. */
    startIso: string;
    endIso: string;
    timezone: string;
    description?: string;
  },
): Promise<string> {
  const res = await fetch(
    `${GOOGLE_CALENDAR_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: event.summary,
        description: event.description ?? "Booked via AI Receptionist",
        start: { dateTime: event.startIso, timeZone: event.timezone },
        end: { dateTime: event.endIso, timeZone: event.timezone },
      }),
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`[calendar] createEvent failed: ${res.status} ${body}`);
  }

  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  const res = await fetch(
    `${GOOGLE_CALENDAR_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok && res.status !== 410) {
    const body = await res.text();
    throw new Error(`[calendar] deleteEvent failed: ${res.status} ${body}`);
  }
}
