import { app } from "../../app.ts";
import {
  makeBusiness,
  makeGoogleAccount,
  makeOwner,
  makePhoneNumber,
  makeService,
} from "./factories.ts";
import { BOOKINGS } from "./fake-google.ts";

type Json = Record<string, unknown>;

/** A request as the agent sends it. */
export const sendAsAgent = (token: string, method: string, path: string, json?: Json) =>
  app.request(`/api/agent${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: json && JSON.stringify(json),
  });

export const AGENT_API_KEY = process.env.AGENT_API_KEY!;

export const CALLER = "+14155550123";

/** A business with a number, one service and a calendar, open 9 to 5 on weekdays in New York. */
export async function makeOpenBusiness(
  overrides: Parameters<typeof makeBusiness>[0] = {},
  phone: Parameters<typeof makePhoneNumber>[1] = {},
) {
  const ownerId = overrides.ownerId ?? (await makeOwner()).id;
  const account = await makeGoogleAccount(ownerId, {
    accessTokenExpiresAt: new Date(0),
  });
  const business = await makeBusiness({
    ownerId,
    calendarAccountId: account.id,
    calendarExternalId: BOOKINGS.id,
    ...overrides,
  });
  const service = await makeService(business.id, {
    name: "Colour",
    durationMinutes: 60,
    bufferAfterMinutes: 15,
  });
  const { e164 } = await makePhoneNumber(business.id, phone);
  return { business, service, number: e164 };
}

/** Opens a call the way the agent does, and answers with a sender that carries its pass. */
export async function openCall(
  dialledNumber: string,
  callerPhone: string | null = CALLER,
) {
  const callId = crypto.randomUUID();
  const res = await sendAsAgent(AGENT_API_KEY, "POST", "/calls", {
    callId,
    roomName: "room-1",
    dialledNumber,
    callerPhone,
  });
  const opened = (await res.json()) as {
    pass: string;
    greeting: string;
    models: Json;
  };
  return {
    callId,
    greeting: opened.greeting,
    models: opened.models,
    send: (method: string, path: string, json?: Json) =>
      sendAsAgent(opened.pass, method, `/call${path}`, json),
  };
}
