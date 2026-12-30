/** LiveKit forgets a number when the install moves to another server of it, or loses its own storage, and our table does not. */
import { log } from "./log.ts";
import { isOnLiveKitCloud } from "./providers/livekit.ts";
import { connectPhoneLine } from "./providers/phone-line.ts";
import { boss, CONNECT_PHONE_LINE, type PhoneLineJob } from "./queue.ts";
import { getPhoneNumber, listPhoneNumbers } from "./repositories/phone-numbers.ts";

/** A job for each, so that one LiveKit refuses holds up no other. */
export async function queueSavedLines(): Promise<void> {
  for (const { businessId } of await listPhoneNumbers()) {
    await boss.send(CONNECT_PHONE_LINE, { businessId });
  }
}

export async function connectSavedLine({ businessId }: PhoneLineJob): Promise<void> {
  const line = await getPhoneNumber(businessId);
  if (!line) return;
  const { e164: number, allowedAddresses } = line;
  if (!isOnLiveKitCloud && !allowedAddresses) {
    log.warn({ businessId }, "Left out a number that names no provider addresses");
    return;
  }
  await connectPhoneLine({ number, allowedAddresses });
}
