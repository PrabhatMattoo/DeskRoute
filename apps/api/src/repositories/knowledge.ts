import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { knowledgeItems, escalations } from "../db/schema.ts";

/** One transaction, so an answer never sits behind a question that still shows as waiting. False when the question is gone. */
export async function resolveEscalation(
  businessId: string,
  escalationId: string,
  answer: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [resolved] = await tx
      .update(escalations)
      .set({ status: "resolved", answer, resolvedAt: new Date() })
      .where(
        and(eq(escalations.id, escalationId), eq(escalations.businessId, businessId)),
      )
      .returning({ question: escalations.question });
    if (!resolved) return false;

    await tx.insert(knowledgeItems).values({
      businessId,
      sourceEscalationId: escalationId,
      question: resolved.question,
      answer,
    });
    return true;
  });
}

/** Every answer goes into the prompt at the start of a call, so there is a limit. */
const KNOWLEDGE_PROMPT_LIMIT = 300;

/** Oldest first, so the start of the prompt stays the same as answers are added. */
export async function listKnowledgeForPrompt(businessId: string) {
  return db
    .select({ question: knowledgeItems.question, answer: knowledgeItems.answer })
    .from(knowledgeItems)
    .where(eq(knowledgeItems.businessId, businessId))
    .orderBy(knowledgeItems.createdAt)
    .limit(KNOWLEDGE_PROMPT_LIMIT);
}

export async function listKnowledge(businessId: string) {
  return db
    .select({
      id: knowledgeItems.id,
      question: knowledgeItems.question,
      answer: knowledgeItems.answer,
      createdAt: knowledgeItems.createdAt,
    })
    .from(knowledgeItems)
    .where(eq(knowledgeItems.businessId, businessId))
    .orderBy(desc(knowledgeItems.createdAt))
    .limit(100);
}

/** Reopens the question it answered, which could otherwise never be answered again. */
export async function deleteKnowledge(businessId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(knowledgeItems)
      .where(and(eq(knowledgeItems.id, id), eq(knowledgeItems.businessId, businessId)))
      .returning({ sourceEscalationId: knowledgeItems.sourceEscalationId });
    if (!deleted?.sourceEscalationId) return;

    await tx
      .update(escalations)
      .set({ status: "pending", answer: null, resolvedAt: null })
      .where(
        and(
          eq(escalations.id, deleted.sourceEscalationId),
          eq(escalations.businessId, businessId),
        ),
      );
  });
}
