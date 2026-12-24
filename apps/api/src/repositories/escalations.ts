import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { callers, escalations } from "../db/schema.ts";

/**
 * At most once per call and question. Inserts first, since two tool calls in one turn would both
 * miss a SELECT and the second insert would fail.
 */
export async function createEscalation(
  businessId: string,
  input: {
    callId: string | null;
    callerId: string | null;
    callerPhone: string | null;
    callerName: string | null;
    question: string;
    transcriptExcerpt: string | null;
  },
): Promise<void> {
  await db
    .insert(escalations)
    .values({ businessId, ...input })
    .onConflictDoNothing();
}

export async function listEscalations(
  businessId: string,
  status: "pending" | "resolved",
) {
  return db
    .select({
      id: escalations.id,
      callId: escalations.callId,
      callerPhone: escalations.callerPhone,
      // The name given with the question wins over the one on file.
      callerName: sql<
        string | null
      >`coalesce(${escalations.callerName}, ${callers.name})`,
      question: escalations.question,
      status: escalations.status,
      answer: escalations.answer,
      createdAt: escalations.createdAt,
    })
    .from(escalations)
    .leftJoin(callers, eq(escalations.callerId, callers.id))
    .where(and(eq(escalations.businessId, businessId), eq(escalations.status, status)))
    .orderBy(desc(escalations.createdAt))
    .limit(100);
}
