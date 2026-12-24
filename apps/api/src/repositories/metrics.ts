import { and, count, eq, gte } from "drizzle-orm";
import type { BusinessHours } from "../domain/schemas.ts";
import { db } from "../db/client.ts";
import { calls, escalations, appointments } from "../db/schema.ts";
import { isAfterHours } from "../domain/business-hours.ts";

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
    .where(and(eq(calls.businessId, businessId), gte(calls.startedAt, since)));

  return rows.reduce(
    (n, r) => n + (isAfterHours(r.startedAt, hours, timeZone) ? 1 : 0),
    0,
  );
}

export async function countCalls(businessId: string, since: Date): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(calls)
    .where(and(eq(calls.businessId, businessId), gte(calls.startedAt, since)));
  return Number(rows[0]!.count);
}

export async function countAbandonedCalls(
  businessId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(calls)
    .where(
      and(
        eq(calls.businessId, businessId),
        eq(calls.outcome, "abandoned"),
        gte(calls.startedAt, since),
      ),
    );
  return Number(rows[0]!.count);
}

export async function countConfirmedBookings(
  businessId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(appointments)
    .where(
      and(
        eq(appointments.businessId, businessId),
        eq(appointments.status, "confirmed"),
        gte(appointments.createdAt, since),
      ),
    );
  return Number(rows[0]!.count);
}

/** Every pending escalation, ignoring the period: an unanswered question does not age out. */
export async function countPendingEscalations(businessId: string): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(escalations)
    .where(
      and(eq(escalations.businessId, businessId), eq(escalations.status, "pending")),
    );
  return Number(rows[0]!.count);
}
