import { and, asc, desc, eq, gt, gte, lt, ne, or, sql } from "drizzle-orm";
import { db, type Transaction } from "../db/client.ts";
import { EXCLUSION_VIOLATION, violates } from "../db/pg-error.ts";
import { appointments, calls } from "../db/schema.ts";
import type { BusyRange } from "../providers/calendar.ts";
import { queueAppointmentWrite } from "../queue.ts";

export type AppointmentRow = typeof appointments.$inferSelect;

type AppointmentTimes = {
  /** Null once the service has been deleted. */
  serviceId: string | null;
  serviceName: string;
  startTime: Date;
  endTime: Date;
  /** The padded block to reserve. Null for a request, which holds no time. */
  blockStart: Date | null;
  blockEnd: Date | null;
};

type CreateAppointmentInput = AppointmentTimes & {
  id: string;
  callId: string;
  callerId: string | null;
  callerPhone: string | null;
  /** Independent of `callers.name`: an anonymous caller has no row to hang it on. */
  callerName: string | null;
  status: "requested" | "confirmed";
};

/** Whose appointments a call may see and change. */
export type Caller = { callId: string; callerPhone: string | null };

const oneOf = (businessId: string, id: string) =>
  and(eq(appointments.businessId, businessId), eq(appointments.id, id));

const belongsTo = ({ callId, callerPhone }: Caller) =>
  or(
    eq(appointments.callId, callId),
    callerPhone ? eq(appointments.callerPhone, callerPhone) : undefined,
  );

const changed = { calendarWrittenAt: null, updatedAt: sql`now()` };

/** Google follows each change through a job, saved with it so that neither exists without the other. */
async function changeAndQueue(
  businessId: string,
  change: (tx: Transaction) => Promise<AppointmentRow[]>,
): Promise<AppointmentRow | null> {
  return db.transaction(async (tx) => {
    const [row] = await change(tx);
    if (!row) return null;
    await queueAppointmentWrite(tx, { businessId, appointmentId: row.id });
    return row;
  });
}

export async function getAppointmentById(
  businessId: string,
  id: string,
): Promise<AppointmentRow | null> {
  const rows = await db.select().from(appointments).where(oneOf(businessId, id));
  return rows[0] ?? null;
}

export async function getCallersAppointment(
  businessId: string,
  caller: Caller,
  id: string,
): Promise<AppointmentRow | null> {
  const rows = await db
    .select()
    .from(appointments)
    .where(and(oneOf(businessId, id), belongsTo(caller)));
  return rows[0] ?? null;
}

/** The blocks `appointments_no_overlap` would refuse between two moments, without the one being moved. */
export async function listHeldBlocks(
  businessId: string,
  from: Date,
  to: Date,
  movingId?: string,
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
        movingId ? ne(appointments.id, movingId) : undefined,
      ),
    );
  return rows.flatMap(({ start, end }) => (start && end ? [{ start, end }] : []));
}

/** Null when another caller holds the block, which `appointments_no_overlap` settles. */
export async function createAppointment(
  businessId: string,
  input: CreateAppointmentInput,
): Promise<AppointmentRow | null> {
  return changeAndQueue(businessId, (tx) =>
    tx
      .insert(appointments)
      .values({ businessId, ...input })
      .onConflictDoNothing()
      .returning(),
  );
}

/** One statement, so the new time is taken as the old one is given back. Null when the new one is held. */
export async function moveAppointment(
  businessId: string,
  id: string,
  times: AppointmentTimes,
): Promise<AppointmentRow | null> {
  try {
    return await changeAndQueue(businessId, (tx) =>
      tx
        .update(appointments)
        .set({ ...times, ...changed, status: "confirmed" })
        .where(oneOf(businessId, id))
        .returning(),
    );
  } catch (err) {
    if (violates(err, EXCLUSION_VIOLATION, "appointments_no_overlap")) return null;
    throw err;
  }
}

export async function cancelAppointment(
  businessId: string,
  id: string,
): Promise<AppointmentRow | null> {
  return changeAndQueue(businessId, (tx) =>
    tx
      .update(appointments)
      .set({ ...changed, status: "cancelled" })
      .where(oneOf(businessId, id))
      .returning(),
  );
}

/** Only while it still has the time that was written, since a caller may have moved it meanwhile. */
export async function markWritten(written: AppointmentRow): Promise<void> {
  await db
    .update(appointments)
    .set({ calendarWrittenAt: new Date() })
    .where(
      and(
        oneOf(written.businessId, written.id),
        eq(appointments.status, written.status),
        eq(appointments.startTime, written.startTime ?? new Date(0)),
      ),
    );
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
      calendarWrittenAt: appointments.calendarWrittenAt,
      isTest: sql<boolean>`coalesce(${calls.isTest}, false)`,
      createdAt: appointments.createdAt,
    })
    .from(appointments)
    .leftJoin(calls, eq(appointments.callId, calls.id))
    .where(eq(appointments.businessId, businessId))
    .orderBy(desc(appointments.startTime))
    .limit(100);
}

/** The caller's appointments still to come that start between two moments. */
export async function listUpcoming(
  businessId: string,
  caller: Caller,
  from: Date,
  to: Date,
) {
  return db
    .select({
      id: appointments.id,
      service: appointments.serviceName,
      startTime: appointments.startTime,
      status: appointments.status,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.businessId, businessId),
        belongsTo(caller),
        gt(appointments.startTime, new Date()),
        gte(appointments.startTime, from),
        lt(appointments.startTime, to),
        ne(appointments.status, "cancelled"),
      ),
    )
    .orderBy(asc(appointments.startTime));
}
