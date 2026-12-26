import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { stopClock, TEN_TO_ELEVEN } from "./helpers/clock.ts";
import { makeAppointment, makeCalendarAppointment, rowsOf } from "./helpers/factories.ts";
import { fakeGoogle } from "./helpers/fake-google.ts";
import { runJobs } from "./helpers/jobs.ts";
import { CALLER, makeOpenBusiness, openCall } from "./helpers/calls.ts";

stopClock();

const TEN = TEN_TO_ELEVEN.startTime.toISOString();

const rows = rowsOf.appointments;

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

/** This caller has already booked ten o'clock, and it is in the calendar. */
async function withBooking() {
  const all = await setUp();
  const { id, eventId } = await makeCalendarAppointment(all.google, all.business.id, {
    ...TEN_TO_ELEVEN,
    callId: all.call.callId,
    callerPhone: CALLER,
    callerName: "Dana",
    serviceId: all.service.id,
    serviceName: all.service.name,
  });
  return { ...all, id, eventId };
}

describe("finding times", () => {
  it("offers three that are open and free", async () => {
    const { google, times } = await setUp();
    google.add("dentist", "2026-10-08T13:00:00Z", "2026-10-08T14:00:00Z");

    expect(await times()).toEqual({
      status: "offered",
      closed: false,
      isAskedTimeFree: null,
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

  /** The first three of the day would tell a caller who wants two o'clock that it is not free. */
  it("offers the times nearest to the one asked for, and says whether that one is free", async () => {
    const { google, times } = await setUp();
    const atTwo = "date=2026-10-08&time=14:00";
    expect(await times(atTwo)).toMatchObject({
      isAskedTimeFree: true,
      times: [
        "2026-10-08T17:45:00.000Z",
        "2026-10-08T18:00:00.000Z",
        "2026-10-08T18:15:00.000Z",
      ],
    });

    google.add("dentist", "2026-10-08T18:00:00.000Z", "2026-10-08T19:00:00.000Z");
    expect(await times(atTwo)).toMatchObject({
      isAskedTimeFree: false,
      times: expect.not.arrayContaining(["2026-10-08T18:00:00.000Z"]),
    });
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
    await runJobs();

    const [row] = await rows();
    expect(row).toMatchObject({
      status: "confirmed",
      callerName: "Dana",
      startTime: new Date(TEN),
      endTime: new Date("2026-10-08T15:00:00Z"),
      blockEnd: new Date("2026-10-08T15:15:00Z"),
    });
    const event = google.events().get(row!.id.replaceAll("-", ""))!;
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
    await runJobs();

    expect(await rows()).toHaveLength(1);
    expect(google.events().size).toBe(1);
  });

  it("books once when the same request arrives twice at the same moment", async () => {
    const { google, book } = await setUp();
    const id = randomUUID();

    expect(await Promise.all([book(TEN, id), book(TEN, id)])).toEqual([
      "confirmed",
      "confirmed",
    ]);
    await runJobs();
    expect(google.events().size).toBe(1);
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
    const { business, book } = await setUp();
    // Google has not heard of it yet, which is when only the database can tell.
    await makeAppointment(business.id, {
      blockStart: new Date("2026-10-08T14:30:00Z"),
      blockEnd: new Date("2026-10-08T15:30:00Z"),
    });

    expect(await book()).toBe("taken");
    expect(await runJobs()).toBe(0);
  });

  it("refuses a time the owner has filled in the calendar since", async () => {
    const { google, book } = await setUp();
    google.add("dentist", TEN, "2026-10-08T14:30:00Z");
    expect(await book()).toBe("taken");
  });

  it("saves a request that holds no time when the calendar cannot be read", async () => {
    const { google, book } = await setUp();
    google.down.add("busy");

    expect(await book()).toBe("requested");
    expect(await rows()).toMatchObject([
      { status: "requested", blockStart: null, blockEnd: null },
    ]);
    expect(google.events().size).toBe(0);
  });

  /** The caller has already heard that it is booked. */
  it("reaches the calendar in the end when Google is down at first", async () => {
    const { google, book } = await setUp();
    google.down.add("write");

    expect(await book()).toBe("confirmed");
    expect(await runJobs()).toBe(0);
    expect(await rows()).toMatchObject([{ calendarWrittenAt: null }]);

    google.down.clear();
    expect(await runJobs()).toBe(1);
    expect(google.events().size).toBe(1);
    expect(await rows()).toMatchObject([{ calendarWrittenAt: expect.any(Date) }]);
  });

  it("stays one event when Google took it and its answer was lost", async () => {
    const { google, book } = await setUp();
    const id = randomUUID();
    await book(TEN, id);
    google.add(id.replaceAll("-", ""), TEN, "2026-10-08T15:15:00.000Z");

    expect(await runJobs()).toBe(1);
    expect([...google.events().values()]).toMatchObject([
      { summary: expect.stringContaining("Dana") },
    ]);
  });
});

describe("moving a booking", () => {
  const HALF_PAST_TEN = "2026-10-08T14:30:00.000Z";

  async function booked() {
    const all = await withBooking();
    const move = async (start: string) => {
      const sent = { serviceId: all.service.id, start };
      const res = await all.call.send("PUT", `/appointments/${all.id}/time`, sent);
      return (await res.json()).status as string;
    };
    return { ...all, move };
  }

  /** Its own time is busy in both calendars, and must not stand in its way. */
  it("offers and takes a time that overlaps its old one", async () => {
    const { google, id, move, times } = await booked();
    expect(
      (await times(`date=2026-10-08&partOfDay=morning&movingId=${id}`)).times,
    ).toEqual([
      "2026-10-08T13:00:00.000Z",
      "2026-10-08T13:15:00.000Z",
      "2026-10-08T13:30:00.000Z",
    ]);

    expect(await move(HALF_PAST_TEN)).toBe("moved");
    expect(await move(HALF_PAST_TEN)).toBe("moved");
    await runJobs();

    expect(await rows()).toMatchObject([
      { startTime: new Date(HALF_PAST_TEN), blockEnd: new Date("2026-10-08T15:45:00Z") },
    ]);
    expect([...google.events().values()]).toMatchObject([
      { start: { dateTime: HALF_PAST_TEN } },
    ]);
  });

  it("keeps the old time when another caller holds the new one, or Google cannot be read", async () => {
    const { google, business, move } = await booked();
    await makeAppointment(business.id, {
      createdAt: new Date(0),
      blockStart: new Date("2026-10-08T15:15:00Z"),
      blockEnd: new Date("2026-10-08T16:15:00Z"),
    });
    expect(await move(HALF_PAST_TEN)).toBe("taken");
    google.down.add("busy");
    expect(await move("2026-10-08T18:00:00.000Z")).toBe("unreadable");

    const kept = (await rows()).filter(({ callerName }) => callerName === "Dana");
    expect(kept).toMatchObject([{ status: "confirmed", startTime: new Date(TEN) }]);
  });
});

describe("cancelling", () => {
  it("frees the time in the database at once, and in the calendar once Google answers", async () => {
    const { google, call, book, id } = await withBooking();
    google.down.add("write");

    await call.send("POST", `/appointments/${id}/cancel`);
    expect(await runJobs()).toBe(0);
    google.down.clear();
    expect(await runJobs()).toBe(1);

    expect(google.events().size).toBe(0);
    expect(await book()).toBe("confirmed");
  });

  /** Saying "requested" here would promise the caller something nobody saved. */
  it("is not undone by the old request arriving again", async () => {
    const { business, call, book } = await setUp();
    const { id } = await makeAppointment(business.id, {
      ...TEN_TO_ELEVEN,
      callId: call.callId,
      status: "cancelled",
    });

    expect(await book(TEN, id)).toBe("not-offered");
    expect(await rows()).toMatchObject([{ status: "cancelled" }]);
  });
});
