import { eq } from "drizzle-orm";
import type { BusinessHours } from "../domain/schemas.ts";
import { db } from "../db/client.ts";
import { businesses, phoneNumbers } from "../db/schema.ts";

export type BusinessRow = typeof businesses.$inferSelect;

const businessFields = {
  id: businesses.id,
  name: businesses.name,
  agentName: businesses.agentName,
  industry: businesses.industry,
  timezone: businesses.timezone,
  description: businesses.description,
  agentGreeting: businesses.agentGreeting,
  agentFarewell: businesses.agentFarewell,
  agentFallback: businesses.agentFallback,
  businessHours: businesses.businessHours,
  minNoticeMinutes: businesses.minNoticeMinutes,
  maxAdvanceDays: businesses.maxAdvanceDays,
  recordCalls: businesses.recordCalls,
  checklistDismissed: businesses.checklistDismissed,
  hoursSeen: businesses.hoursSeen,
  ownerId: businesses.ownerId,
  calendarAccountId: businesses.calendarAccountId,
  calendarExternalId: businesses.calendarExternalId,
} as const;

/** A business as every route reads it. */
export type Business = { [K in keyof typeof businessFields]: BusinessRow[K] };

export async function getBusinessByOwner(ownerId: string): Promise<Business | null> {
  const rows = await db
    .select(businessFields)
    .from(businesses)
    .where(eq(businesses.ownerId, ownerId))
    .orderBy(businesses.createdAt)
    .limit(1);
  return rows[0] ?? null;
}

export async function getBusinessById(id: string): Promise<Business | null> {
  const rows = await db
    .select(businessFields)
    .from(businesses)
    .where(eq(businesses.id, id))
    .limit(1);
  return rows[0] ?? null;
}

/** The call path: the dialled number decides whose configuration answers. */
export async function getBusinessByPhoneNumber(e164: string): Promise<Business | null> {
  const rows = await db
    .select(businessFields)
    .from(businesses)
    .innerJoin(phoneNumbers, eq(phoneNumbers.businessId, businesses.id))
    .where(eq(phoneNumbers.e164, e164))
    .limit(1);
  return rows[0] ?? null;
}

export async function listPhoneNumbers(businessId: string) {
  return db
    .select()
    .from(phoneNumbers)
    .where(eq(phoneNumbers.businessId, businessId))
    .orderBy(phoneNumbers.createdAt);
}

export async function addPhoneNumber(input: {
  businessId: string;
  e164: string;
  provider?: typeof phoneNumbers.$inferInsert.provider;
  providerSid?: string;
  label?: string;
}): Promise<void> {
  await db.insert(phoneNumbers).values(input);
}

export async function createBusiness(input: {
  name: string;
  industry: string;
  timezone: string;
  ownerId: string;
  description?: string;
  agentName?: string;
  agentGreeting?: string;
  agentFarewell?: string;
  agentFallback?: string;
  businessHours?: BusinessHours;
  minNoticeMinutes?: number;
  maxAdvanceDays?: number;
}): Promise<Business> {
  const rows = await db.insert(businesses).values(input).returning(businessFields);
  return rows[0]!;
}

export async function updateBusiness(
  id: string,
  patch: Partial<
    Pick<
      BusinessRow,
      | "name"
      | "agentName"
      | "industry"
      | "description"
      | "agentGreeting"
      | "agentFarewell"
      | "agentFallback"
      | "businessHours"
      | "minNoticeMinutes"
      | "maxAdvanceDays"
      | "recordCalls"
      | "checklistDismissed"
      | "hoursSeen"
      | "timezone"
      | "calendarAccountId"
      | "calendarExternalId"
    >
  >,
): Promise<void> {
  await db
    .update(businesses)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(businesses.id, id));
}
