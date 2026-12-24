/** What LiveKit says about the person who joined: a caller on the phone, or the owner testing in the browser. */
export type Joined =
  { testBusinessId: string } | { dialledNumber: string; callerPhone: string | null };

const withPlus = (number: string) => (number.startsWith("+") ? number : `+${number}`);

/** Null when there is no number to say which business was called. */
export function whoIsCalling(attributes: Record<string, string>): Joined | null {
  const { testBusinessId } = attributes;
  if (testBusinessId) return { testBusinessId };

  const dialled = attributes["sip.trunkPhoneNumber"]?.trim();
  if (!dialled) return null;
  return {
    dialledNumber: withPlus(dialled),
    // Null for a withheld number. A placeholder would read one caller's bookings to the next.
    callerPhone: attributes["sip.phoneNumber"]?.trim() || null,
  };
}
