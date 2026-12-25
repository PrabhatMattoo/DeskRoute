/** What only a real calendar confirms: it keeps the whole padded block busy, and gives it back. */
import { and, isNotNull } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, db } from "../db/client.ts";
import { businesses } from "../db/schema.ts";
import {
  addDays,
  filterByBusy,
  generateCandidateSlots,
  localDateIso,
} from "../domain/scheduling.ts";
import {
  deleteCalendarEvent,
  fetchBusyRanges,
  listCalendarChanges,
  listOwnedCalendars,
  putCalendarEvent,
} from "../providers/calendar.ts";
import { getGoogleAccessToken } from "../providers/google-access.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Read as the file loads, since `describe.skipIf` cannot wait for a hook. */
async function connectedBusiness() {
  const [business] = await db
    .select()
    .from(businesses)
    .where(
      and(
        isNotNull(businesses.calendarAccountId),
        isNotNull(businesses.calendarExternalId),
      ),
    )
    .limit(1);
  if (!business?.calendarAccountId || !business.calendarExternalId) return null;
  const token = await getGoogleAccessToken(business.ownerId, business.calendarAccountId);
  return token && { business, calendar: { token, id: business.calendarExternalId } };
}

const connected = await connectedBusiness();
if (!connected) {
  console.warn("Skipped the calendar tests, since no business has a working calendar");
}

afterAll(closeDb);

describe.skipIf(!connected)("Google Calendar, for real", () => {
  // Empty only when every test here is skipped, so nothing reads it.
  const { business, calendar } = connected || ({} as never);

  it("lists the chosen calendar among those the account owns", async () => {
    const owned = await listOwnedCalendars(calendar.token);
    expect(owned?.map(({ id }) => id)).toContain(calendar.id);
  });

  it("holds the padded block while the event stands, says what the owner did, and frees it", async () => {
    const now = new Date();
    const candidates = generateCandidateSlots({
      hours: business.businessHours,
      policy: business,
      service: { durationMinutes: 30, bufferBeforeMinutes: 10, bufferAfterMinutes: 15 },
      timeZone: business.timezone,
      now,
      fromDate: addDays(localDateIso(now, business.timezone), 2),
      days: 7,
    });
    const isFree = async (from: Date, to: Date) =>
      filterByBusy(candidates, await fetchBusyRanges(calendar, from, to));
    const [slot] = await isFree(candidates[0]!.blockStart, candidates.at(-1)!.blockEnd);
    expect(slot, "no free time in the coming week").toBeDefined();
    const { blockStart, blockEnd } = slot!;

    const { syncToken } = await listCalendarChanges(calendar, null);
    const appointmentId = crypto.randomUUID();
    const event = {
      summary: "DeskRoute automated test, safe to delete",
      description: "Written by calendar.live.test.ts, which deletes it again.",
      start: blockStart,
      end: blockEnd,
      timeZone: business.timezone,
    };
    const changed = async () => (await listCalendarChanges(calendar, syncToken)).changes;
    try {
      // Twice, as a job does when the first answer is lost.
      await putCalendarEvent(calendar, appointmentId, event);
      await putCalendarEvent(calendar, appointmentId, event);
      expect(await changed()).toEqual([
        { appointmentId, isDeleted: false, start: blockStart, end: blockEnd },
      ]);

      // An hour either side, or Google cuts the busy time to the hours asked about.
      const busy = await fetchBusyRanges(
        calendar,
        new Date(blockStart.getTime() - HOUR_MS),
        new Date(blockEnd.getTime() + HOUR_MS),
      );
      expect(busy.some(({ start, end }) => start <= blockStart && end >= blockEnd)).toBe(
        true,
      );
    } finally {
      await deleteCalendarEvent(calendar, appointmentId);
    }
    // Deleted already, which a repeated job meets.
    await deleteCalendarEvent(calendar, appointmentId);
    expect(await changed()).toMatchObject([{ appointmentId, isDeleted: true }]);
    expect(await isFree(blockStart, blockEnd)).toContainEqual(slot);
  });
});
