import { and, count, eq, gte, isNull, or } from "drizzle-orm";
import type { BusinessHours } from "../domain/schemas.ts";
import { db } from "../db/client.ts";
import { appointments, calls, questions } from "../db/schema.ts";
import { isAfterHours } from "../domain/business-hours.ts";

/** The owner's own tests are no measure of the business. */
const realCallsSince = (businessId: string, since: Date) =>
  and(
    eq(calls.businessId, businessId),
    eq(calls.isTest, false),
    gte(calls.startedAt, since),
  );

/**
 * Counted in memory because opening hours are jsonb read in the agent's own
 * zone, and `isAfterHours` already carries that logic under test.
 */
export async function countAfterHoursCalls(
  businessId: string,
  since: Date,
  hours: BusinessHours,
  timeZone: string,
): Promise<number> {
  const rows = await db
    .select({ startedAt: calls.startedAt })
    .from(calls)
    .where(realCallsSince(businessId, since));

  return rows.reduce(
    (n, r) => n + (isAfterHours(r.startedAt, hours, timeZone) ? 1 : 0),
    0,
  );
}

export async function countCalls(businessId: string, since: Date): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(calls)
    .where(realCallsSince(businessId, since));
  return Number(rows[0]!.count);
}

export async function countAbandonedCalls(
  businessId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(calls)
    .where(and(realCallsSince(businessId, since), eq(calls.outcome, "abandoned")));
  return Number(rows[0]!.count);
}

export async function countConfirmedBookings(
  businessId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(appointments)
    .leftJoin(calls, eq(appointments.callId, calls.id))
    .where(
      and(
        or(isNull(calls.id), eq(calls.isTest, false)),
        eq(appointments.businessId, businessId),
        eq(appointments.status, "confirmed"),
        gte(appointments.createdAt, since),
      ),
    );
  return Number(rows[0]!.count);
}

/** Every one still waiting, ignoring the period: an unanswered question does not age out. */
export async function countWaitingQuestions(businessId: string): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(questions)
    .where(and(eq(questions.businessId, businessId), isNull(questions.resolvedAt)));
  return Number(rows[0]!.count);
}
