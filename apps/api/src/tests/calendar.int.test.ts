import { describe, expect, it, vi } from "vitest";
import { getBusinessById } from "../repositories/businesses.ts";
import { makeBusiness, makeGoogleAccount } from "./helpers/factories.ts";
import { BOOKINGS, fakeGoogle } from "./helpers/fake-google.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const HOUR_MS = 60 * 60 * 1000;

/** An owner who connected `BOOKINGS` over an hour ago, so the token has to be renewed. */
async function connectedOwner() {
  const google = fakeGoogle();
  const { ownerId, cookie } = await signUpOwner();
  const account = await makeGoogleAccount(ownerId, {
    accessTokenExpiresAt: new Date(Date.now() - HOUR_MS),
  });
  const business = await makeBusiness({
    ownerId,
    calendarAccountId: account.id,
    calendarExternalId: BOOKINGS.id,
  });
  const read = async () => send("GET", "/api/admin/calendar", undefined, cookie);
  return { google, business, account, cookie, read };
}

describe("the calendar status", () => {
  it("is connected more than an hour after connecting", async () => {
    const { read } = await connectedOwner();
    expect(await (await read()).json()).toMatchObject({
      connected: { id: BOOKINGS.id, name: "Bookings" },
      broken: false,
    });
  });

  it("turns off when access is removed in Google, and keeps the choice", async () => {
    const { google, business, read } = await connectedOwner();
    google.renew = () => Response.json({ error: "invalid_grant" }, { status: 400 });

    expect(await (await read()).json()).toMatchObject({
      calendars: [],
      connected: null,
      broken: true,
    });
    expect((await getBusinessById(business.id))?.calendarExternalId).toBe(BOOKINGS.id);
  });

  it("turns off when Google refuses a token that has not run out yet", async () => {
    const { google, read } = await connectedOwner();
    google.acceptedToken = "another";
    expect(await (await read()).json()).toMatchObject({ connected: null, broken: true });
  });

  it("is an error, and not a disconnection, when the calendar service is down", async () => {
    const { google, read } = await connectedOwner();
    google.down.add("list");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await read()).status).toBe(500);
    logged.mockRestore();
  });

  it("leaves out an account linked only for signing in", async () => {
    const google = fakeGoogle();
    const { ownerId, cookie } = await signUpOwner();
    await makeGoogleAccount(ownerId, { scope: "openid,email,profile" });
    await makeBusiness({ ownerId });
    google.acceptedToken = "first";

    const res = await send("GET", "/api/admin/calendar", undefined, cookie);
    expect(await res.json()).toMatchObject({
      calendars: [],
      connected: null,
      broken: false,
    });
  });
});

describe("choosing a calendar", () => {
  it("refuses one the account does not own", async () => {
    const { business, account, cookie } = await connectedOwner();

    const res = await send(
      "PATCH",
      "/api/admin/calendar",
      { accountId: account.id, calendarId: "someone-else@example.com" },
      cookie,
    );

    expect(res.status).toBe(409);
    expect((await getBusinessById(business.id))?.calendarExternalId).toBe(BOOKINGS.id);
  });
});
