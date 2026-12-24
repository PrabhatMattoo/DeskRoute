import { sql } from "drizzle-orm";
import { symmetricEncrypt } from "better-auth/crypto";
import { CALENDAR_SCOPES } from "../../providers/calendar.ts";
import { account, user } from "../../db/auth-schema.ts";
import { db } from "../../db/client.ts";
import {
  businesses,
  callers,
  calls,
  escalations,
  appointments,
  services,
  phoneNumbers,
} from "../../db/schema.ts";
import { env } from "../../env.ts";

/** Every business belongs to a user, so emptying that table empties all the others. */
export async function emptyDatabase(): Promise<void> {
  await db.execute(sql`TRUNCATE TABLE "user", verification CASCADE`);
}

let seq = 0;

/** From the range kept for fiction, and a new one each time. */
const nextPhone = () => `+1${200 + (++seq % 700)}5550100`;

const uniq = () => `${Date.now()}-${++seq}`;

export async function makeOwner() {
  const rows = await db
    .insert(user)
    .values({ name: "Dana Whitfield", email: `owner-${uniq()}@example.com` })
    .returning();
  return rows[0]!;
}

/** Google linked for the calendar, with the tokens encrypted the way Better Auth stores them. */
export async function makeGoogleAccount(
  userId: string,
  overrides: Partial<typeof account.$inferInsert> = {},
) {
  const encrypted = (data: string) =>
    symmetricEncrypt({ key: env.BETTER_AUTH_SECRET, data });
  const rows = await db
    .insert(account)
    .values({
      userId,
      providerId: "google",
      accountId: uniq(),
      accessToken: await encrypted("first"),
      refreshToken: await encrypted("refresh"),
      accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scope: ["openid", "email", "profile", ...CALENDAR_SCOPES].join(","),
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeBusiness(
  overrides: Partial<typeof businesses.$inferInsert> = {},
) {
  const rows = await db
    .insert(businesses)
    .values({
      name: "Test Business",
      industry: "Pet services",
      timezone: "America/New_York",
      description: "A test business.",
      agentName: "Riley",
      agentGreeting: "Thanks for calling Test Business.",
      agentFarewell: "Goodbye.",
      agentFallback: "Let me check with the team.",
      ownerId: overrides.ownerId ?? (await makeOwner()).id,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeCaller(
  businessId: string,
  overrides: Partial<typeof callers.$inferInsert> = {},
) {
  const rows = await db
    .insert(callers)
    .values({
      businessId,
      phoneNumber: nextPhone(),
      lastSeenAt: new Date(),
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeCall(
  businessId: string,
  overrides: Partial<typeof calls.$inferInsert> = {},
) {
  const rows = await db
    .insert(calls)
    .values({
      businessId,
      callerPhone: nextPhone(),
      roomName: `call-${uniq()}`,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeEscalation(
  businessId: string,
  overrides: Partial<typeof escalations.$inferInsert> = {},
) {
  const rows = await db
    .insert(escalations)
    .values({
      businessId,
      callerPhone: nextPhone(),
      question: "Do you have parking?",
      status: "pending",
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeAppointment(
  businessId: string,
  overrides: Partial<typeof appointments.$inferInsert> = {},
) {
  const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const rows = await db
    .insert(appointments)
    .values({
      businessId,
      callerPhone: nextPhone(),
      serviceName: "Haircut",
      startTime,
      endTime: new Date(startTime.getTime() + 60 * 60 * 1000),
      status: "confirmed",
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeService(
  businessId: string,
  overrides: Partial<typeof services.$inferInsert> = {},
) {
  const rows = await db
    .insert(services)
    .values({
      businessId,
      name: `Haircut ${uniq()}`,
      price: "$45",
      durationMinutes: 30,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makePhoneNumber(
  businessId: string,
  overrides: Partial<typeof phoneNumbers.$inferInsert> = {},
) {
  const rows = await db
    .insert(phoneNumbers)
    .values({ businessId, e164: nextPhone(), ...overrides })
    .returning();
  return rows[0]!;
}

/** What a table holds, for a test in another app that has no database of its own. */
export const rowsOf = (table: "calls" | "appointments") =>
  db.select().from(table === "calls" ? calls : appointments);
