import { describe, expect, it } from "vitest";
import { syncCalendars } from "../calendar-sync.ts";
import { db } from "../db/client.ts";
import { appointments } from "../db/schema.ts";
import { chooseCalendar, getBusinessById } from "../repositories/businesses.ts";
import { makeOpenBusiness } from "./helpers/calls.ts";
import { stopClock } from "./helpers/clock.ts";
import { makeAppointment } from "./helpers/factories.ts";
import { BOOKINGS, fakeGoogle, OTHER_CALENDAR } from "./helpers/fake-google.ts";
import { runJobs } from "./helpers/jobs.ts";

stopClock();

const at = (time: string) => new Date(`2026-10-08T${time}:00.000Z`);

/** Ten to eleven, with a quarter of an hour of cleanup after it. */
const TEN_TO_ELEVEN = {
  startTime: at("14:00"),
  endTime: at("15:00"),
  blockStart: at("14:00"),
  blockEnd: at("15:15"),
};

const rows = () => db.select().from(appointments).orderBy(appointments.createdAt);

/** An appointment that is in Google, with the calendar looked at once since. */
async function bookedAndSynced(overrides: Parameters<typeof makeAppointment>[1] = {}) {
  const google = fakeGoogle();
  const { business } = await makeOpenBusiness();
  const { id, startTime, endTime, blockStart, blockEnd } = await makeAppointment(
    business.id,
    { ...TEN_TO_ELEVEN, ...overrides },
  );
  const eventId = id.replaceAll("-", "");
  google.add(
    eventId,
    (blockStart ?? startTime)!.toISOString(),
    (blockEnd ?? endTime)!.toISOString(),
  );
  await syncCalendars();
  return { google, business, id, eventId };
}

describe("an event the owner changes in Google", () => {
  it("cancels the appointment when it is deleted", async () => {
    const { google, eventId } = await bookedAndSynced();
    google.remove(eventId);
    await syncCalendars();
    expect(await rows()).toMatchObject([{ status: "cancelled" }]);
  });

  it("moves the appointment with its cleanup time, and says the new time in its title", async () => {
    const { google, eventId } = await bookedAndSynced();
    google.add(
      eventId,
      "2026-10-08T17:00:00.000Z",
      "2026-10-08T18:15:00.000Z",
      "Bring the swatches",
    );

    await syncCalendars();
    await runJobs();

    expect(await rows()).toMatchObject([
      { startTime: at("17:00"), endTime: at("18:00"), blockEnd: at("18:15") },
    ]);
    expect(google.events().get(eventId)).toMatchObject({
      summary: expect.stringContaining("1:00–2:00 PM"),
      description: "Bring the swatches",
    });
  });

  /** The owner may double up on purpose, and the database lets only one of the two hold the time. */
  it("is followed even onto another appointment", async () => {
    const { google, business, eventId, id } = await bookedAndSynced();
    const other = await makeAppointment(business.id, {
      startTime: at("17:00"),
      endTime: at("18:00"),
      blockStart: at("17:00"),
      blockEnd: at("18:00"),
    });
    google.add(eventId, "2026-10-08T17:30:00.000Z", "2026-10-08T18:45:00.000Z");

    await syncCalendars();

    const byId = new Map((await rows()).map((row) => [row.id, row]));
    expect(byId.get(id)).toMatchObject({ startTime: at("17:30"), blockStart: null });
    expect(byId.get(other.id)).toMatchObject({ blockStart: at("17:00") });
  });

  it("is still noticed after Google has forgotten where we were", async () => {
    const { google, eventId } = await bookedAndSynced();
    google.remove(eventId);
    google.forgetsTokens = true;
    await syncCalendars();
    expect(await rows()).toMatchObject([{ status: "cancelled" }]);
  });

  it("leaves alone an appointment that is over, and one Google has yet to be told about", async () => {
    const past = await bookedAndSynced({
      startTime: new Date("2026-10-06T14:00:00Z"),
      endTime: new Date("2026-10-06T15:00:00Z"),
      blockStart: null,
      blockEnd: null,
    });
    past.google.remove(past.eventId);
    const newer = await makeAppointment(past.business.id, {
      ...TEN_TO_ELEVEN,
      calendarWrittenAt: null,
    });
    past.google.add(
      newer.id.replaceAll("-", ""),
      at("20:00").toISOString(),
      at("21:00").toISOString(),
    );

    await syncCalendars();

    expect(await rows()).toMatchObject([
      { status: "confirmed" },
      { status: "confirmed", startTime: at("14:00") },
    ]);
  });
});

describe("choosing another calendar", () => {
  it("takes the appointments still to come along", async () => {
    const { google, business, eventId } = await bookedAndSynced();
    const { calendarAccountId } = business;

    await chooseCalendar((await getBusinessById(business.id))!, {
      accountId: calendarAccountId!,
      calendarId: OTHER_CALENDAR.id,
    });
    await runJobs();

    expect([...google.events(OTHER_CALENDAR.id).keys()]).toEqual([eventId]);
    expect(google.events(BOOKINGS.id).size).toBe(0);
  });
});
