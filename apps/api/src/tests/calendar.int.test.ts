import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { getAgentById } from "@receptionist/core/repositories/agents.ts";
import { makeAgent, makeGoogleAccount } from "@receptionist/core/tests/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const HOUR_MS = 60 * 60 * 1000;
const BOOKINGS = { id: "bookings@example.com", summary: "Bookings", primary: true };

/** What Google answers, by address. The calendar list only accepts `tokenInUse`. */
let google: { refresh: () => Response; calendars: () => Response; tokenInUse: string };

beforeEach(() => {
  google = {
    refresh: () => Response.json({ access_token: "renewed", expires_in: 3600 }),
    calendars: () => Response.json({ items: [BOOKINGS] }),
    tokenInUse: "renewed",
  };
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const { hostname } = new URL(input instanceof Request ? input.url : input);
    if (hostname === "oauth2.googleapis.com") return google.refresh();
    const bearer = new Headers(init?.headers).get("Authorization");
    return bearer === `Bearer ${google.tokenInUse}`
      ? google.calendars()
      : new Response(null, { status: 401 });
  });
});

afterEach(() => void vi.unstubAllGlobals());

/** An owner who connected `BOOKINGS` over an hour ago, so the token has to be renewed. */
async function connectedOwner() {
  const { ownerId, cookie } = await signUpOwner();
  const account = await makeGoogleAccount(ownerId, {
    accessTokenExpiresAt: new Date(Date.now() - HOUR_MS),
  });
  const agent = await makeAgent({
    ownerId,
    calendarAccountId: account.id,
    calendarExternalId: BOOKINGS.id,
  });
  const read = async () => send("GET", "/api/admin/calendar", undefined, cookie);
  return { agent, account, cookie, read };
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
    const { agent, read } = await connectedOwner();
    google.refresh = () => Response.json({ error: "invalid_grant" }, { status: 400 });

    expect(await (await read()).json()).toEqual({
      calendars: [],
      connected: null,
      broken: true,
    });
    expect((await getAgentById(agent.id))?.calendarExternalId).toBe(BOOKINGS.id);
  });

  it("turns off when Google refuses a token that has not run out yet", async () => {
    const { read } = await connectedOwner();
    google.tokenInUse = "another";
    expect(await (await read()).json()).toMatchObject({ connected: null, broken: true });
  });

  it("is an error, and not a disconnection, when the calendar service is down", async () => {
    const { read } = await connectedOwner();
    google.calendars = () => new Response("down", { status: 503 });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await read()).status).toBe(500);
    logged.mockRestore();
  });

  it("leaves out an account linked only for signing in", async () => {
    const { ownerId, cookie } = await signUpOwner();
    await makeGoogleAccount(ownerId, { scope: "openid,email,profile" });
    await makeAgent({ ownerId });
    google.tokenInUse = "first";

    const res = await send("GET", "/api/admin/calendar", undefined, cookie);
    expect(await res.json()).toEqual({ calendars: [], connected: null, broken: false });
  });
});

describe("choosing a calendar", () => {
  it("refuses one the account does not own", async () => {
    const { agent, account, cookie } = await connectedOwner();

    const res = await send(
      "PATCH",
      "/api/admin/calendar",
      { accountId: account.id, calendarId: "someone-else@example.com" },
      cookie,
    );

    expect(res.status).toBe(409);
    expect((await getAgentById(agent.id))?.calendarExternalId).toBe(BOOKINGS.id);
  });
});
