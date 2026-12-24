import { user } from "../db/auth-schema.ts";
import { db } from "../db/client.ts";

/** The person an install belongs to, or null before anyone has signed up. */
export async function getOwner() {
  const rows = await db.select().from(user).orderBy(user.createdAt).limit(1);
  return rows[0] ?? null;
}
