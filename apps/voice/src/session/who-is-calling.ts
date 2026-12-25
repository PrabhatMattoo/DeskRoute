import { isValidPhoneNumber } from "libphonenumber-js/max";
import { z } from "zod";

/** What LiveKit says about the person who joined: a caller on the phone, or the owner testing in the browser. */
export type Joined =
  { testBusinessId: string } | { dialledNumber: string; callerPhone: string | null };

function e164Number(sent = ""): string | null {
  const number = sent.trim();
  const parsed = z.e164().safeParse(number.startsWith("+") ? number : `+${number}`);
  return parsed.success ? parsed.data : null;
}

/** Null for a hidden caller, who arrives as a word such as "anonymous" or as a number that cannot exist. */
function callerNumber(sent?: string): string | null {
  const number = e164Number(sent);
  return number && isValidPhoneNumber(number) ? number : null;
}

/** Null when there is no number to say which business was called. */
export function whoIsCalling(attributes: Record<string, string>): Joined | null {
  const { testBusinessId } = attributes;
  if (testBusinessId) return { testBusinessId };

  // A number that is really connected may be missing from the library's list, so it is not asked here.
  const dialledNumber = e164Number(attributes["sip.trunkPhoneNumber"]);
  if (!dialledNumber) return null;
  // A placeholder for a withheld number would read one caller's bookings to the next.
  return { dialledNumber, callerPhone: callerNumber(attributes["sip.phoneNumber"]) };
}
