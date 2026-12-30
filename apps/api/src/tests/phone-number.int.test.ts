import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { phoneNumbers } from "../db/schema.ts";
import { makeBusiness, makePhoneNumber } from "./helpers/factories.ts";
import { fakeLiveKit } from "./helpers/fake-livekit.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const NUMBER = "+15035550142";

async function setUp() {
  const livekit = fakeLiveKit();
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const connect = (number: string, forwardedFrom: string | null = null) =>
    send(
      "PUT",
      "/api/admin/phone-number",
      { number, forwardedFrom, allowedAddresses: null },
      cookie,
    );
  const remove = () => send("DELETE", "/api/admin/phone-number", undefined, cookie);
  const saved = () => db.select().from(phoneNumbers);
  return { livekit, business, connect, remove, saved };
}

describe("a business's phone number", () => {
  it("is set up once in LiveKit, however often the owner saves it", async () => {
    const { livekit, business, connect, saved } = await setUp();

    expect((await connect("+1 (503) 555-0142")).status).toBe(204);
    expect((await connect(NUMBER, "+1 503 555 0177")).status).toBe(204);

    expect(livekit.trunks).toMatchObject([{ numbers: [NUMBER] }]);
    expect(livekit.rules).toHaveLength(1);
    expect(await saved()).toMatchObject([
      {
        businessId: business.id,
        e164: NUMBER,
        forwardedFrom: "+15035550177",
        lastCallAt: null,
      },
    ]);
  });

  it("is not saved while LiveKit can't take it, and connects on the next try", async () => {
    const { livekit, connect, saved } = await setUp();
    livekit.isDown = true;
    expect((await connect(NUMBER)).status).toBe(500);
    expect(await saved()).toEqual([]);

    livekit.isDown = false;
    expect((await connect(NUMBER)).status).toBe(204);
  });

  /** Each of these would send somebody's callers to the wrong place, or to nobody. */
  it("is refused when it is another business's, a second one, or its own forwarding", async () => {
    const { connect, saved } = await setUp();
    const theirs = await makePhoneNumber((await makeBusiness()).id, {
      e164: "+15035550111",
    });

    expect((await connect(theirs.e164)).status).toBe(409);
    expect((await connect(NUMBER, NUMBER)).status).toBe(400);
    await connect(NUMBER);
    expect((await connect("+15035550123")).status).toBe(409);

    expect(await saved()).toMatchObject([theirs, { e164: NUMBER }]);
  });

  it("takes only DeskRoute's own trunk with it when it is removed", async () => {
    const { livekit, business, remove, saved } = await setUp();
    await makePhoneNumber(business.id, { e164: NUMBER });
    const byHand = { sipTrunkId: "ST_hand", name: "Office", numbers: [NUMBER] };
    livekit.trunks = [
      { sipTrunkId: "ST_ours", name: `DeskRoute ${NUMBER}`, numbers: [NUMBER] },
      byHand,
    ];

    await remove();

    expect(livekit.trunks).toEqual([byHand]);
    expect(await saved()).toEqual([]);
  });
});
