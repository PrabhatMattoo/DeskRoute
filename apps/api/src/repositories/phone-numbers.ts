import { eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { phoneNumbers } from "../db/schema.ts";

export async function getPhoneNumber(businessId: string) {
  const rows = await db
    .select()
    .from(phoneNumbers)
    .where(eq(phoneNumbers.businessId, businessId))
    .orderBy(phoneNumbers.createdAt)
    .limit(1);
  return rows[0] ?? null;
}

/** Every number of the install, whichever business it belongs to. */
export async function listPhoneNumbers() {
  return db.select().from(phoneNumbers).orderBy(phoneNumbers.createdAt);
}

/** False when the number belongs to another business. */
export async function savePhoneNumber(
  businessId: string,
  {
    e164,
    ...details
  }: { e164: string; forwardedFrom: string | null; allowedAddresses: string[] | null },
): Promise<boolean> {
  const saved = await db
    .insert(phoneNumbers)
    .values({ businessId, e164, ...details })
    .onConflictDoUpdate({
      target: phoneNumbers.e164,
      set: details,
      setWhere: eq(phoneNumbers.businessId, businessId),
    })
    .returning({ id: phoneNumbers.id });
  return saved.length > 0;
}

export async function deletePhoneNumber(businessId: string): Promise<void> {
  await db.delete(phoneNumbers).where(eq(phoneNumbers.businessId, businessId));
}

/** The number decides which business answers. Null when nobody here has it. */
export async function takeCallOn(e164: string) {
  const rows = await db
    .update(phoneNumbers)
    .set({ lastCallAt: new Date() })
    .where(eq(phoneNumbers.e164, e164))
    .returning();
  return rows[0] ?? null;
}
