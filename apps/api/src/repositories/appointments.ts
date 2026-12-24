import { and, asc, desc, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "../db/client.ts";
import { appointments } from "../db/schema.ts";
import type { BusyRange } from "../providers/calendar.ts";

export type AppointmentRow = typeof appointments.$inferSelect;

type CreateAppointmentInput = {
  id: string;
  callerId: string | null;
  callerPhone: string | null;
  /** Independent of `callers.name`: an anonymous caller has no row to hang it on. */
  callerName: string | null;
  serviceId: string;
  serviceName: string;
  startTime: Date;
  endTime: Date;
  /** The padded block to reserve. Null for a request, which holds no time. */
  blockStart: Date | null;
  blockEnd: Date | null;
  status: "requested" | "confirmed";
};

const oneOf = (businessId: string, id: string) =>
  and(eq(appointments.businessId, businessId), eq(appointments.id, id));

export async function getAppointmentById(
  businessId: string,
  id: string,
): Promise<AppointmentRow | null> {
  const rows = await db.select().from(appointments).where(oneOf(businessId, id));
  return rows[0] ?? null;
}

/** The blocks `appointments_no_overlap` would refuse between two moments. */
export async function listHeldBlocks(
  businessId: string,
  from: Date,
  to: Date,
): Promise<BusyRange[]> {
  const rows = await db
    .select({ start: appointments.blockStart, end: appointments.blockEnd })
    .from(appointments)
    .where(
      and(
        eq(appointments.businessId, businessId),
        eq(appointments.status, "confirmed"),
        lt(appointments.blockStart, to),
        gt(appointments.blockEnd, from),
      ),
    );
  return rows.flatMap(({ start, end }) => (start && end ? [{ start, end }] : []));
}

/** Null when another caller holds the block, which `appointments_no_overlap` settles. */
export async function createAppointment(
  businessId: string,
  input: CreateAppointmentInput,
): Promise<AppointmentRow | null> {
  const [created] = await db
    .insert(appointments)
    .values({ businessId, ...input })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}

/** Written once the calendar event exists, so the row names a live event. */
export async function attachExternalEvent(
  businessId: string,
  id: string,
  externalEventId: string,
): Promise<void> {
  await db
    .update(appointments)
    .set({ externalEventId, updatedAt: new Date() })
    .where(oneOf(businessId, id));
}

/** Drops the confirmed row out of `appointments_no_overlap`, releasing the block. */
export async function releaseToRequested(businessId: string, id: string): Promise<void> {
  await db
    .update(appointments)
    .set({ status: "requested", blockStart: null, blockEnd: null, updatedAt: new Date() })
    .where(oneOf(businessId, id));
}

export async function listAppointments(businessId: string) {
  return db
    .select({
      id: appointments.id,
      callerPhone: appointments.callerPhone,
      callerName: appointments.callerName,
      service: appointments.serviceName,
      startTime: appointments.startTime,
      endTime: appointments.endTime,
      status: appointments.status,
      externalEventId: appointments.externalEventId,
      createdAt: appointments.createdAt,
    })
    .from(appointments)
    .where(eq(appointments.businessId, businessId))
    .orderBy(desc(appointments.startTime))
    .limit(100);
}

/** Non-null by design: querying with a placeholder reads one caller's
 *  appointments to another. */
export async function getUpcomingByPhone(businessId: string, callerPhone: string) {
  return db
    .select({
      id: appointments.id,
      service: appointments.serviceName,
      startTime: appointments.startTime,
      endTime: appointments.endTime,
      status: appointments.status,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.businessId, businessId),
        eq(appointments.callerPhone, callerPhone),
        gt(appointments.startTime, new Date()),
        ne(appointments.status, "cancelled"),
      ),
    )
    .orderBy(asc(appointments.startTime))
    .limit(10);
}

export async function cancelAppointment(
  businessId: string,
  id: string,
): Promise<AppointmentRow | null> {
  const [cancelled] = await db
    .update(appointments)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(oneOf(businessId, id))
    .returning();
  return cancelled ?? null;
}
