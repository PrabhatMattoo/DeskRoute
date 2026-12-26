import { onTestFinished, vi } from "vitest";

type Moment = { dateTime: string; timeZone?: string };

type Event = {
  summary?: string;
  description?: string;
  status?: "confirmed" | "cancelled";
  start: Moment;
  end: Moment;
};

type Stored = Event & { version: number };

/** The calendar the fake account owns, and another one of its own. */
export const BOOKINGS = {
  id: "bookings@example.com",
  summary: "Bookings",
  primary: true,
};

export const OTHER_CALENDAR = { id: "other@example.com", summary: "Other" };

const refusal = (code: number) => Response.json({ error: { code } }, { status: code });

/** Stands in for Google at `fetch`. `calendar.live.test.ts` holds it to what the real one answers. */
export function fakeGoogle({ letThrough }: { letThrough?: RegExp } = {}) {
  /** Every event by calendar and id. A deleted one stays, as it does at Google. */
  const calendars = new Map<string, Map<string, Stored>>();
  let version = 0;

  const eventsOf = (calendarId: string) => {
    const events = calendars.get(calendarId) ?? new Map<string, Stored>();
    calendars.set(calendarId, events);
    return events;
  };
  const put = (calendarId: string, id: string, event: Event) => {
    eventsOf(calendarId).set(id, { ...event, version: ++version });
  };
  const standing = (calendarId: string) =>
    [...eventsOf(calendarId)].filter(([, event]) => event.status !== "cancelled");

  const google = {
    /** The events a person would see, by id. */
    events: (calendarId = BOOKINGS.id) => new Map<string, Event>(standing(calendarId)),
    /** What the owner does by hand. */
    add: (id: string, start: string, end: string, description?: string) =>
      put(BOOKINGS.id, id, {
        start: { dateTime: start },
        end: { dateTime: end },
        description,
      }),
    remove: (id: string) => {
      const event = eventsOf(BOOKINGS.id).get(id)!;
      put(BOOKINGS.id, id, { ...event, status: "cancelled" });
    },
    /** What the token request answers. */
    renew: () => Response.json({ access_token: "renewed", expires_in: 3600 }),
    /** The only token the calendar accepts. */
    acceptedToken: "renewed",
    /** Requests that answer as an outage. */
    down: new Set<"list" | "busy" | "write">(),
    /** Answers 200 and says inside it that the calendar could not be read. */
    unreadable: false,
    /** Forgets every sync token it gave out, as Google does after a while. */
    forgetsTokens: false,
  };

  function busyIn(calendarId: string): Response {
    if (google.unreadable) {
      const errors = [{ domain: "global", reason: "notFound" }];
      return Response.json({ calendars: { [calendarId]: { errors, busy: [] } } });
    }
    const busy = standing(calendarId).map(([, { start, end }]) => ({
      start: start.dateTime,
      end: end.dateTime,
    }));
    return Response.json({ calendars: { [calendarId]: { busy } } });
  }

  function changesIn(calendarId: string, url: URL): Response {
    const since = url.searchParams.get("syncToken");
    if (since && google.forgetsTokens) return refusal(410);
    const items = [...eventsOf(calendarId)]
      .filter(([, event]) => event.version > Number(since ?? 0))
      .map(([id, { status = "confirmed", start, end }]) => ({ id, status, start, end }));
    return Response.json({ items, nextSyncToken: String(version) });
  }

  function write(calendarId: string, id: string, init: RequestInit): Response {
    if (google.down.has("write")) return refusal(503);
    const stored = eventsOf(calendarId).get(id);
    if (init.method === "DELETE") {
      if (!stored) return refusal(404);
      if (stored.status === "cancelled") return refusal(410);
      put(calendarId, id, { ...stored, status: "cancelled" });
      return new Response(null, { status: 204 });
    }
    const event = JSON.parse(init.body as string) as Event & { id: string };
    if (init.method === "POST" && eventsOf(calendarId).has(event.id)) return refusal(409);
    if (init.method === "PATCH") put(calendarId, id, { ...stored, ...event });
    else put(calendarId, init.method === "POST" ? event.id : id, event);
    return Response.json({ id: event.id });
  }

  function calendar(url: URL, init: RequestInit = {}): Response {
    if (
      new Headers(init.headers).get("Authorization") !== `Bearer ${google.acceptedToken}`
    )
      return refusal(401);
    if (url.pathname.endsWith("/calendarList")) {
      return google.down.has("list")
        ? refusal(503)
        : Response.json({ items: [BOOKINGS, OTHER_CALENDAR] });
    }
    if (url.pathname.endsWith("/freeBusy")) {
      if (google.down.has("busy")) return refusal(503);
      const { items } = JSON.parse(init.body as string) as { items: { id: string }[] };
      return busyIn(items[0]!.id);
    }
    const [, calendarId = "", eventId = ""] =
      /calendars\/([^/]+)\/events\/?([^/]*)$/.exec(url.pathname) ?? [];
    const id = decodeURIComponent(calendarId);
    return (init.method ?? "GET") === "GET"
      ? changesIn(id, url)
      : write(id, eventId, init);
  }

  const realFetch = fetch;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === "oauth2.googleapis.com") return google.renew();
    if (url.hostname === "www.googleapis.com") return calendar(url, init);
    if (letThrough?.test(url.hostname)) return realFetch(input, init);
    throw new Error(`a test reached ${url.hostname}`);
  });
  onTestFinished(() => void vi.unstubAllGlobals());
  return google;
}
