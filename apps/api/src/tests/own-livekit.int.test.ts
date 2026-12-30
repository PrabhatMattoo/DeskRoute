import { beforeAll, describe, expect, it, vi } from "vitest";

const NUMBER = "+15035550142";
const PROVIDER = "54.172.60.0/30";

/** Which LiveKit it is gets read once when the API starts, so this file starts one with a server of its own. */
beforeAll(() => {
  vi.stubEnv("LIVEKIT_URL", "ws://livekit:7880");
  vi.resetModules();
  return () => vi.unstubAllEnvs();
});

async function setUp() {
  const { fakeLiveKit } = await import("./helpers/fake-livekit.ts");
  const { makeBusiness, makePhoneNumber } = await import("./helpers/factories.ts");
  const { send, signUpOwner } = await import("./helpers/signed-in.ts");
  const livekit = fakeLiveKit();
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const path = "/api/admin/phone-number";
  return {
    livekit,
    business,
    makeBusiness,
    makePhoneNumber,
    connect: async (allowedAddresses: string | null) =>
      (
        await send(
          "PUT",
          path,
          { number: NUMBER, forwardedFrom: null, allowedAddresses },
          cookie,
        )
      ).status,
    remove: () => send("DELETE", path, undefined, cookie),
  };
}

/** The server is on the internet, so anybody's computer could send it a call from a made-up number. */
describe("a number on a LiveKit server of your own", () => {
  it("lets in the phone provider alone, from the first number to the last", async () => {
    const { livekit, connect, remove } = await setUp();
    // LiveKit skips an address it can't read, and then asks for none at all.
    for (const refused of [null, " , ", "54.172.60", `${PROVIDER} twilio.com`]) {
      expect(await connect(refused)).toBe(400);
    }
    expect(livekit.trunks).toEqual([]);

    expect(await connect("192.0.2.1")).toBe(204);
    // Without a trunk in it, the rule would take the calls that no trunk let in.
    expect(livekit.rules).toMatchObject([{ trunkIds: [livekit.trunks[0]!.sipTrunkId] }]);

    expect(await connect(`${PROVIDER}, 54.244.51.0/30\n`)).toBe(204);
    expect(livekit.trunks).toMatchObject([
      { numbers: [NUMBER], allowedAddresses: [PROVIDER, "54.244.51.0/30"] },
    ]);

    await remove();
    expect(livekit.rules).toEqual([]);
  });

  it("is set up again when LiveKit has lost it, unless nobody said who may call", async () => {
    const { livekit, business, makeBusiness, makePhoneNumber } = await setUp();
    await makePhoneNumber(business.id, { e164: NUMBER, allowedAddresses: [PROVIDER] });
    const other = await makeBusiness();
    await makePhoneNumber(other.id);
    const { connectSavedLine } = await import("../phone-lines.ts");

    await connectSavedLine({ businessId: business.id });
    await connectSavedLine({ businessId: other.id });

    expect(livekit.trunks).toMatchObject([
      { numbers: [NUMBER], allowedAddresses: [PROVIDER] },
    ]);
  });
});
