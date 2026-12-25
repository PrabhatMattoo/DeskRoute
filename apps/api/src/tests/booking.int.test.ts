import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { db } from "../db/client.ts";
import { appointments } from "../db/schema.ts";
import { stopClock } from "./helpers/clock.ts";
import { makeAppointment } from "./helpers/factories.ts";
import { fakeGoogle } from "./helpers/fake-google.ts";
import { makeOpenBusiness, openCall } from "./helpers/calls.ts";

stopClock();

/** Ten o'clock the day after. */
const TEN = "2026-10-08T14:00:00.000Z";

const rows = () => db.select().from(appointments);

async function setUp() {
  const google = fakeGoogle();
  const { business, service, number } = await makeOpenBusiness();
  const call = await openCall(number);
  const book = async (start = TEN, id: string = randomUUID()) => {
    const res = await call.send("POST", "/appointments", {
      id,
      serviceId: service.id,
      start,
      callerName: "Dana",
    });
    return (await res.json()).status as string;
  };
  const times = async (asked = "date=2026-10-08") =>
    (await call.send("GET", `/times?serviceId=${service.id}&${asked}`)).json();
  return { google, business, service, number, call, book, times };
}

describe("finding times", () => {
  it("offers three that are open and free", async () => {
    const { google, times } = await setUp();
    google.events.set("lunch", {
      summary: "Dentist",
      start: { dateTime: "2026-10-08T13:00:00Z" },
      end: { dateTime: "2026-10-08T14:00:00Z" },
    });

    expect(await times()).toEqual({
      status: "offered",
      closed: false,
      times: [TEN, "2026-10-08T14:15:00.000Z", "2026-10-08T14:30:00.000Z"],
    });
  });

  it("leaves out a time only our own bookings hold, which would be offered for ever", async () => {
    const { business, times } = await setUp();
    // Nine to ten is booked, and the owner has deleted its event in Google.
    await makeAppointment(business.id, {
      blockStart: new Date("2026-10-08T13:00:00Z"),
      blockEnd: new Date(TEN),
    });
    expect((await times()).times[0]).toBe(TEN);
  });

  it("carries on past a day the business is closed", async () => {
    const { times } = await setUp();
    // Saturday, so the first time is on Monday.
    expect(await times("date=2026-10-10")).toMatchObject({
      status: "offered",
      closed: true,
      times: [
        expect.stringMatching(/^2026-10-12T13:00/),
        expect.any(String),
        expect.any(String),
      ],
    });
  });

  it("says a day has gone by, rather than offering today", async () => {
    const { times } = await setUp();
    expect(await times("date=2026-10-06")).toMatchObject({ status: "past", times: [] });
  });

  it("offers nothing once Google no longer lets DeskRoute in", async () => {
    const { google, times } = await setUp();
    google.renew = () => Response.json({ error: "invalid_grant" }, { status: 400 });
    expect(await times()).toMatchObject({ status: "no-calendar", times: [] });
  });
});

describe("a calendar Google cannot read", () => {
  /** Google says so inside a 200, which would pass for an empty day. */
  it("is not taken for an empty one", async () => {
    const { google, times, book } = await setUp();
    google.unreadable = true;
    expect(await times()).toMatchObject({ status: 500 });
    expect(await book()).toBe("requested");
  });
});

describe("booking", () => {
  it("holds the cleanup time too, in the database and in the calendar", async () => {
    const { google, book } = await setUp();

    expect(await book()).toBe("confirmed");

    const [row] = await rows();
    expect(row).toMatchObject({
      status: "confirmed",
      callerName: "Dana",
      startTime: new Date(TEN),
      endTime: new Date("2026-10-08T15:00:00Z"),
      blockEnd: new Date("2026-10-08T15:15:00Z"),
    });
    const event = google.events.get(row!.externalEventId!)!;
    expect(new Date(event.end.dateTime)).toEqual(row!.blockEnd);
    expect(event.end.timeZone).toBe("America/New_York");
  });

  it("books once when the same request arrives twice", async () => {
    const { google, book } = await setUp();
    const id = randomUUID();

    expect([await book(TEN, id), await book(TEN, id)]).toEqual([
      "confirmed",
      "confirmed",
    ]);

    expect(await rows()).toHaveLength(1);
    expect(google.events.size).toBe(1);
  });

  it("books once when the same request arrives twice at the same moment", async () => {
    const { google, book } = await setUp();
    const id = randomUUID();

    expect(await Promise.all([book(TEN, id), book(TEN, id)])).toEqual([
      "confirmed",
      "confirmed",
    ]);
    expect(google.events.size).toBe(1);
  });

  it("keeps a time offered before the caller took a while to choose", async () => {
    const { book } = await setUp();
    // 30 minutes' notice made 10:30 the first time at 10:00. It is now 10:05.
    vi.setSystemTime(new Date("2026-10-07T14:05:00Z"));
    expect(await book("2026-10-07T14:30:00.000Z")).toBe("confirmed");
  });

  it("refuses a time outside opening hours", async () => {
    const { book } = await setUp();
    expect(await book("2026-10-08T07:00:00.000Z")).toBe("not-offered");
    expect(await rows()).toEqual([]);
  });

  it("refuses a time another caller holds, and writes nothing to the calendar", async () => {
    const { google, business, book } = await setUp();
    // Google has not heard of it yet, which is when only the database can tell.
    await makeAppointment(business.id, {
      blockStart: new Date("2026-10-08T14:30:00Z"),
      blockEnd: new Date("2026-10-08T15:30:00Z"),
    });

    expect(await book()).toBe("taken");
    expect(google.events.size).toBe(0);
  });

  it("refuses a time the owner has filled in the calendar since", async () => {
    const { google, book } = await setUp();
    google.events.set("new", {
      summary: "Dentist",
      start: { dateTime: TEN },
      end: { dateTime: "2026-10-08T14:30:00Z" },
    });
    expect(await book()).toBe("taken");
  });

  it.each(["busy", "write"] as const)(
    "saves a request that holds no time when the calendar fails: %s",
    async (failing) => {
      const { google, book } = await setUp();
      google.down.add(failing);

      expect(await book()).toBe("requested");
      expect(await rows()).toMatchObject([
        { status: "requested", blockStart: null, blockEnd: null },
      ]);
    },
  );
});

describe("cancelling", () => {
  it("frees the time in the calendar and in the database", async () => {
    const { google, call, book } = await setUp();
    await book();
    const [booked] = (await (await call.send("GET", "/appointments")).json()) as {
      id: string;
    }[];

    await call.send("POST", `/appointments/${booked!.id}/cancel`);

    expect(google.events.size).toBe(0);
    expect(await book()).toBe("confirmed");
  });

  /** Saying "requested" here would promise the caller something nobody saved. */
  it("is not undone by the old request arriving again", async () => {
    const { call, book } = await setUp();
    const id = randomUUID();
    await book(TEN, id);
    await call.send("POST", `/appointments/${id}/cancel`);

    expect(await book(TEN, id)).toBe("not-offered");
    expect(await rows()).toMatchObject([{ status: "cancelled" }]);
  });

  it("cannot reach another business's booking", async () => {
    const { call } = await setUp();
    const other = await makeOpenBusiness();
    const theirs = await makeAppointment(other.business.id);

    const res = await call.send("POST", `/appointments/${theirs.id}/cancel`);

    expect(await res.json()).toEqual({ cancelled: false });
    expect(await rows()).toMatchObject([{ status: "confirmed" }]);
  });
});
