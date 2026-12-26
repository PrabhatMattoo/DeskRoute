import { expect, it } from "vitest";
import { db } from "../db/client.ts";
import { callers } from "../db/schema.ts";
import { stopClock } from "./helpers/clock.ts";
import { makeBusiness, makeCall } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

stopClock();

it("finds calls by name, number, summary, outcome and day, and only this business's", async () => {
  const { ownerId, cookie } = await signUpOwner();
  const { id } = await makeBusiness({ ownerId });
  const [dana] = await db
    .insert(callers)
    .values({ businessId: id, phoneNumber: "+15035550188", name: "Dana Whitfield" })
    .returning();
  await makeCall(id, {
    callerId: dana!.id,
    callerPhone: "+15035550188",
    summary: "Booked a cut",
    outcome: "booked",
  });
  await makeCall(id, {
    callerPhone: "+15035550142",
    summary: "Asked for 10% off, 1 person",
    outcome: "answered",
    // Yesterday evening in New York, and already today in UTC.
    startedAt: new Date("2026-10-07T01:00:00Z"),
  });
  await makeCall((await makeBusiness()).id, { summary: "Booked a cut" });

  const found = async (query: Record<string, string>) => {
    const asked = new URLSearchParams(query);
    const res = await send("GET", `/api/admin/calls?${asked}`, undefined, cookie);
    const rows = (await res.json()) as { summary: string }[];
    return rows.map(({ summary }) => summary).sort();
  };

  const [discount, cut] = ["Asked for 10% off, 1 person", "Booked a cut"];
  expect(await found({})).toEqual([discount, cut]);
  expect(await found({ search: "whitf" })).toEqual([cut]);
  expect(await found({ search: "(503) 555-0142" })).toEqual([discount]);
  // A sign that means "anything" to Postgres, and a digit every number holds.
  expect(await found({ search: "%" })).toEqual([discount]);
  expect(await found({ search: "1 person" })).toEqual([discount]);
  expect(await found({ outcome: "booked" })).toEqual([cut]);
  expect(await found({ period: "today" })).toEqual([cut]);
});
