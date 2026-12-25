import { and, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { db } from "../db/client.ts";
import { calls, callers } from "../db/schema.ts";
import type { CallOutcome, TranscriptEntry } from "../db/schema.ts";

const oneOf = (businessId: string, id: string) =>
  and(eq(calls.businessId, businessId), eq(calls.id, id));

/** The agent makes the id, so opening the same call twice writes one row. False when it was open already. */
export async function createCall(
  businessId: string,
  input: {
    id: string;
    callerId: string | null;
    callerPhone: string | null;
    roomName: string;
    disclosureVersion: string;
    isTest: boolean;
  },
): Promise<boolean> {
  const created = await db
    .insert(calls)
    .values({ businessId, ...input })
    .onConflictDoNothing()
    .returning({ id: calls.id });
  return created.length > 0;
}

/** Set only once audio is being written, so the dashboard never offers a recording nobody made. */
export async function setRecordingKey(
  businessId: string,
  id: string,
  recordingKey: string,
): Promise<void> {
  await db.update(calls).set({ recordingKey }).where(oneOf(businessId, id));
}

export async function finishCall(
  businessId: string,
  id: string,
  ended: { outcome: CallOutcome; transcript: TranscriptEntry[] },
): Promise<void> {
  await db
    .update(calls)
    .set({ endedAt: new Date(), ...ended })
    .where(oneOf(businessId, id));
}

export async function saveCallSummary(
  businessId: string,
  id: string,
  summary: string,
): Promise<void> {
  await db.update(calls).set({ summary }).where(oneOf(businessId, id));
}

export async function listCalls(businessId: string, limit: number, offset: number) {
  return db
    .select({
      id: calls.id,
      callerId: calls.callerId,
      callerPhone: calls.callerPhone,
      callerName: callers.name,
      startedAt: calls.startedAt,
      endedAt: calls.endedAt,
      outcome: calls.outcome,
      summary: calls.summary,
      isTest: calls.isTest,
    })
    .from(calls)
    .leftJoin(callers, eq(calls.callerId, callers.id))
    .where(eq(calls.businessId, businessId))
    .orderBy(desc(calls.startedAt))
    .limit(limit)
    .offset(offset);
}

export async function getCallById(businessId: string, id: string) {
  const rows = await db
    .select({
      id: calls.id,
      callerId: calls.callerId,
      callerPhone: calls.callerPhone,
      callerName: callers.name,
      roomName: calls.roomName,
      startedAt: calls.startedAt,
      endedAt: calls.endedAt,
      outcome: calls.outcome,
      transcript: calls.transcript,
      summary: calls.summary,
      recordingKey: calls.recordingKey,
      isTest: calls.isTest,
    })
    .from(calls)
    .leftJoin(callers, eq(calls.callerId, callers.id))
    .where(oneOf(businessId, id))
    .limit(1);
  return rows[0] ?? null;
}

/** A call whose agent stopped before it could save anything. Its length is never known. */
export async function closeLostCalls(startedBefore: Date): Promise<void> {
  await db
    .update(calls)
    .set({ outcome: "error" })
    .where(and(isNull(calls.outcome), lt(calls.startedAt, startedBefore)));
}

export async function listCallsStartedBefore(moment: Date, limit: number) {
  return db
    .select({ id: calls.id, recordingKey: calls.recordingKey })
    .from(calls)
    .where(lt(calls.startedAt, moment))
    .orderBy(calls.startedAt)
    .limit(limit);
}

export async function deleteCalls(ids: string[]): Promise<void> {
  await db.delete(calls).where(inArray(calls.id, ids));
}
