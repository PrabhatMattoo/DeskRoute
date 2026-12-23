import { sql } from "drizzle-orm";
import { symmetricEncrypt } from "better-auth/crypto";
import { CALENDAR_SCOPES, type AgentProfile, type Service } from "@receptionist/shared";
import { account, user } from "../src/db/auth-schema.js";
import { db } from "../src/db/client.js";
import {
  agents,
  callers,
  calls,
  escalations,
  appointments,
  services,
  phoneNumbers,
} from "../src/db/schema.js";
import { env } from "../src/env.js";

/** Every business belongs to a user, so emptying that table empties all the others. */
export async function emptyDatabase(): Promise<void> {
  await db.execute(sql`TRUNCATE TABLE "user", verification CASCADE`);
}

let seq = 0;
const uniq = () => `${Date.now()}-${++seq}`;

export const AGENT_PROFILE: AgentProfile = {
  name: "Riley",
  greeting: "Thanks for calling Test Business, this is Riley.",
  farewell: "Thanks for calling, goodbye.",
  fallback: "Let me check with the team and get back to you.",
};

/** Deliberately different shapes: slot generation behaves differently for each. */
export const SERVICES: Service[] = [
  {
    id: "33333333-3333-3333-3333-333333333331",
    name: "Haircut",
    price: "$45",
    description: "Wash, cut and style",
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    requiredResources: [],
  },
  {
    id: "33333333-3333-3333-3333-333333333332",
    name: "Colour",
    price: "$120",
    durationMinutes: 120,
    bufferBeforeMinutes: 10,
    bufferAfterMinutes: 15,
    requiredResources: [],
  },
];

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

export async function makeAgent(overrides: Partial<typeof agents.$inferInsert> = {}) {
  const rows = await db
    .insert(agents)
    .values({
      businessName: "Test Business",
      industry: "Pet services",
      timezone: "America/New_York",
      description: "A test business.",
      personaName: AGENT_PROFILE.name,
      greeting: AGENT_PROFILE.greeting,
      farewell: AGENT_PROFILE.farewell,
      fallback: AGENT_PROFILE.fallback,
      ownerId: overrides.ownerId ?? (await makeOwner()).id,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeCaller(
  agentId: string,
  overrides: Partial<typeof callers.$inferInsert> = {},
) {
  const rows = await db
    .insert(callers)
    .values({
      agentId,
      phoneNumber: `+1555${uniq().slice(-7)}`,
      lastSeenAt: new Date(),
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeCall(
  agentId: string,
  overrides: Partial<typeof calls.$inferInsert> = {},
) {
  const rows = await db
    .insert(calls)
    .values({
      agentId,
      callerPhone: `+1555${uniq().slice(-7)}`,
      roomName: `call-${uniq()}`,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeEscalation(
  agentId: string,
  overrides: Partial<typeof escalations.$inferInsert> = {},
) {
  const rows = await db
    .insert(escalations)
    .values({
      agentId,
      callerPhone: `+1555${uniq().slice(-7)}`,
      question: "Do you have parking?",
      status: "pending",
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makeAppointment(
  agentId: string,
  overrides: Partial<typeof appointments.$inferInsert> = {},
) {
  const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const rows = await db
    .insert(appointments)
    .values({
      agentId,
      callerPhone: `+1555${uniq().slice(-7)}`,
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
  agentId: string,
  overrides: Partial<typeof services.$inferInsert> = {},
) {
  const rows = await db
    .insert(services)
    .values({
      agentId,
      name: `Haircut ${uniq()}`,
      price: "$45",
      durationMinutes: 30,
      ...overrides,
    })
    .returning();
  return rows[0]!;
}

export async function makePhoneNumber(
  agentId: string,
  overrides: Partial<typeof phoneNumbers.$inferInsert> = {},
) {
  const rows = await db
    .insert(phoneNumbers)
    .values({ agentId, e164: `+1555${uniq().slice(-7)}`, ...overrides })
    .returning();
  return rows[0]!;
}
