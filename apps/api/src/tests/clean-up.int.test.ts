import { expect, it } from "vitest";
import { cleanUp } from "../clean-up.ts";
import { db } from "../db/client.ts";
import { appointments, calls } from "../db/schema.ts";
import { makeAppointment, makeBusiness } from "./helpers/factories.ts";

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

it("deletes calls past their 90 days, closes one that never ended, and keeps the bookings", async () => {
  const { id: businessId } = await makeBusiness();
  const call = (roomName: string, startedAt: Date, outcome: "answered" | null) => ({
    businessId,
    roomName,
    startedAt,
    outcome,
  });
  const [old] = await db
    .insert(calls)
    .values([
      call("old", daysAgo(91), "answered"),
      call("recent", daysAgo(89), "answered"),
      call("lost", daysAgo(1), null),
      call("under way", new Date(), null),
    ])
    .returning();
  await makeAppointment(businessId, { callId: old!.id });

  await cleanUp();

  const left = await db.select().from(calls).orderBy(calls.startedAt);
  expect(left.map(({ roomName, outcome }) => [roomName, outcome])).toEqual([
    ["recent", "answered"],
    ["lost", "error"],
    ["under way", null],
  ]);
  expect(await db.select().from(appointments)).toMatchObject([{ callId: null }]);
});
