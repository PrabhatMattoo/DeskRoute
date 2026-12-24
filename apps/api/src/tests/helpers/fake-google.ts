import { onTestFinished, vi } from "vitest";

type Event = {
  summary: string;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
};

/** The calendar the fake account owns. */
export const BOOKINGS = {
  id: "bookings@example.com",
  summary: "Bookings",
  primary: true,
};

const down = () => Response.json({ error: { code: 503 } }, { status: 503 });

/** Stands in for Google at `fetch`. `calendar.live.test.ts` holds it to what the real one answers. */
export function fakeGoogle() {
  const google = {
    events: new Map<string, Event>(),
    /** What the token request answers. */
    renew: () => Response.json({ access_token: "renewed", expires_in: 3600 }),
    /** The only token the calendar accepts. */
    acceptedToken: "renewed",
    /** Requests that answer as an outage. */
    down: new Set<"list" | "busy" | "write">(),
    /** Answers 200 and says inside it that the calendar could not be read. */
    unreadable: false,
  };

  async function calendar(url: URL, init: RequestInit | undefined): Promise<Response> {
    const bearer = new Headers(init?.headers).get("Authorization");
    if (bearer !== `Bearer ${google.acceptedToken}`) {
      return Response.json({ error: { code: 401 } }, { status: 401 });
    }
    if (url.pathname.endsWith("/calendarList")) {
      return google.down.has("list") ? down() : Response.json({ items: [BOOKINGS] });
    }
    if (url.pathname.endsWith("/freeBusy")) {
      if (google.down.has("busy")) return down();
      if (google.unreadable) {
        const errors = [{ domain: "global", reason: "notFound" }];
        return Response.json({ calendars: { [BOOKINGS.id]: { errors, busy: [] } } });
      }
      const busy = [...google.events.values()].map(({ start, end }) => ({
        start: start.dateTime,
        end: end.dateTime,
      }));
      return Response.json({ calendars: { [BOOKINGS.id]: { busy } } });
    }
    if (google.down.has("write")) return down();
    if (init?.method === "DELETE") {
      google.events.delete(url.pathname.split("/").at(-1)!);
      return new Response(null, { status: 204 });
    }
    const id = `event-${google.events.size + 1}`;
    google.events.set(id, JSON.parse(init?.body as string) as Event);
    return Response.json({ id });
  }

  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === "oauth2.googleapis.com") return google.renew();
    if (url.hostname === "www.googleapis.com") return calendar(url, init);
    throw new Error(`a test reached ${url.hostname}`);
  });
  onTestFinished(() => void vi.unstubAllGlobals());
  return google;
}
