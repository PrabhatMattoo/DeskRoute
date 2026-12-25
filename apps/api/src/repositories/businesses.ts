import { and, eq, gt, isNotNull, ne } from "drizzle-orm";
import type { BusinessHours } from "../domain/schemas.ts";
import { db } from "../db/client.ts";
import { appointments, businesses, phoneNumbers } from "../db/schema.ts";
import { queueAppointmentWrite, type CalendarChoice } from "../queue.ts";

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
  calendarSyncToken: businesses.calendarSyncToken,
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
    >
  >,
): Promise<void> {
  await db
    .update(businesses)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(businesses.id, id));
}

export async function listBusinessesWithCalendar(): Promise<Business[]> {
  return db
    .select(businessFields)
    .from(businesses)
    .where(
      and(
        isNotNull(businesses.calendarAccountId),
        isNotNull(businesses.calendarExternalId),
      ),
    );
}

export function chosenCalendar(business: Business): CalendarChoice | null {
  const { calendarAccountId: accountId, calendarExternalId: calendarId } = business;
  return accountId && calendarId ? { accountId, calendarId } : null;
}

/** Appointments still to come are written into the calendar chosen now, and taken out of the one before. */
export async function chooseCalendar(
  business: Business,
  choice: CalendarChoice | null,
): Promise<void> {
  const before = chosenCalendar(business);
  const isSame =
    before?.accountId === choice?.accountId && before?.calendarId === choice?.calendarId;

  await db.transaction(async (tx) => {
    await tx
      .update(businesses)
      .set({
        calendarAccountId: choice?.accountId ?? null,
        calendarExternalId: choice?.calendarId ?? null,
        calendarSyncToken: null,
        updatedAt: new Date(),
      })
      .where(eq(businesses.id, business.id));
    if (!choice) return;

    const upcoming = await tx
      .select({ appointmentId: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, business.id),
          gt(appointments.endTime, new Date()),
          ne(appointments.status, "requested"),
        ),
      );
    for (const { appointmentId } of upcoming) {
      await queueAppointmentWrite(tx, {
        businessId: business.id,
        appointmentId,
        ...(before && !isSame && { leaving: before }),
      });
    }
  });
}

/** Only while the same calendar is chosen, since a token means nothing to another one. */
export async function saveSyncToken(business: Business, token: string): Promise<void> {
  await db
    .update(businesses)
    .set({ calendarSyncToken: token })
    .where(
      and(
        eq(businesses.id, business.id),
        eq(businesses.calendarExternalId, business.calendarExternalId ?? ""),
      ),
    );
}
