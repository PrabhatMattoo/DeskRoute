import { expect, it } from "vitest";
import { cleanUp } from "../clean-up.ts";
import { db } from "../db/client.ts";
import { appointments, calls } from "../db/schema.ts";
import { makeAppointment, makeBusiness, makeCall } from "./helpers/factories.ts";

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

it("deletes calls past their 90 days, closes one that never ended, and keeps the bookings", async () => {
  const { id: businessId } = await makeBusiness();
  const old = await makeCall(businessId, {
    roomName: "old",
    startedAt: daysAgo(91),
    outcome: "answered",
  });
  await makeCall(businessId, {
    roomName: "recent",
    startedAt: daysAgo(89),
    outcome: "answered",
  });
  await makeCall(businessId, { roomName: "lost", startedAt: daysAgo(1) });
  await makeCall(businessId, { roomName: "under way" });
  await makeAppointment(businessId, { callId: old.id });

  await cleanUp();

  const left = await db.select().from(calls).orderBy(calls.startedAt);
  expect(left.map(({ roomName, outcome }) => [roomName, outcome])).toEqual([
    ["recent", "answered"],
    ["lost", "error"],
    ["under way", null],
  ]);
  expect(await db.select().from(appointments)).toMatchObject([{ callId: null }]);
});
