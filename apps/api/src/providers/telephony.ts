import { AccessToken } from "livekit-server-sdk";
import { ApiError } from "../api-error.ts";
import { env } from "../env.ts";

/** One number the carrier has free, as its search returns it. */
type AvailableNumber = {
  id: string;
  e164_format: string;
  locality: string;
  region: string;
};

const LIVEKIT_HTTP = env.LIVEKIT_URL.replace("wss://", "https://").replace(
  "ws://",
  "http://",
);

async function makeSipAdminToken(): Promise<string> {
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  at.addSIPGrant({ admin: true });
  return await at.toJwt();
}

/** The callers name the shape of each answer, since LiveKit publishes no type for this service. */
async function twirp(method: string, body: object): Promise<Record<string, unknown>> {
  const res = await fetch(`${LIVEKIT_HTTP}/twirp/livekit.PhoneNumberService/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await makeSipAdminToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `LiveKit PhoneNumberService/${method} failed (${res.status}): ${text}`,
    );
  }
  return res.json();
}

/** Three digits, or nothing. Anything else is not a US area code. */
const AREA_CODE = /^\d{3}$/;

/**
 * The area code is three digits or absent, and always a string. A partial code
 * is a caller mistake the carrier reports as an opaque failure, so it is caught here.
 */
export async function searchPhoneNumbers(areaCode?: string): Promise<AvailableNumber[]> {
  if (areaCode && !AREA_CODE.test(areaCode)) {
    throw new ApiError(
      400,
      `${areaCode} isn't an area code. Give three digits, or leave it blank.`,
    );
  }

  const data = await twirp("SearchPhoneNumbers", {
    country_code: "US",
    ...(areaCode ? { area_code: areaCode } : {}),
    limit: 10,
  });
  return (data.items as AvailableNumber[]) ?? [];
}

export async function purchasePhoneNumber(
  phoneNumber: string,
): Promise<{ e164_format: string; status: string }> {
  const data = await twirp("PurchasePhoneNumber", { phone_numbers: [phoneNumber] });
  const purchased = (
    data.phone_numbers as Array<{ e164_format: string; status: string }>
  )[0];
  if (!purchased) throw new Error(`LiveKit sold no number for ${phoneNumber}`);
  return purchased;
}

export async function releasePhoneNumber(phoneNumber: string): Promise<void> {
  // LiveKit requires dissociating from any dispatch rule before releasing.
  // Without this, ReleasePhoneNumbers returns 400 when the rule would become a catch-all.
  await twirp("UpdatePhoneNumber", {
    phone_number: phoneNumber,
    sip_dispatch_rule_id: "",
  });
  await twirp("ReleasePhoneNumbers", { phone_numbers: [phoneNumber] });
}
