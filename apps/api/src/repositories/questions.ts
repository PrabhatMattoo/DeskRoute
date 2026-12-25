import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { ApiError } from "../api-error.ts";
import { db } from "../db/client.ts";
import { callers, questions } from "../db/schema.ts";

/** About 4,000 tokens. Every answer goes into the prompt of every call, so together they have a limit. */
export const ANSWERS_LIMIT = 16_000;

const isAnswered = (businessId: string) =>
  and(eq(questions.businessId, businessId), isNotNull(questions.answer));

const oneOf = (businessId: string, id: string) =>
  and(eq(questions.businessId, businessId), eq(questions.id, id));

const answersLength = sql<number>`coalesce(sum(length(${questions.question}) + length(${questions.answer})), 0)::int`;

/** At most once per call and question. Two tool calls in one turn would both miss a SELECT, so it only inserts. */
export async function createQuestion(
  businessId: string,
  input: {
    callId: string;
    callerId: string | null;
    callerPhone: string | null;
    callerName: string | null;
    question: string;
  },
): Promise<void> {
  await db
    .insert(questions)
    .values({ businessId, ...input })
    .onConflictDoNothing();
}

export async function listQuestions(businessId: string, status: "waiting" | "answered") {
  return db
    .select({
      id: questions.id,
      callId: questions.callId,
      callerPhone: questions.callerPhone,
      // The name given with the question wins over the one on file.
      callerName: sql<string | null>`coalesce(${questions.callerName}, ${callers.name})`,
      question: questions.question,
      answer: questions.answer,
      createdAt: questions.createdAt,
    })
    .from(questions)
    .leftJoin(callers, eq(questions.callerId, callers.id))
    .where(
      status === "answered"
        ? isAnswered(businessId)
        : and(eq(questions.businessId, businessId), isNull(questions.resolvedAt)),
    )
    .orderBy(desc(questions.createdAt));
}

/** Oldest first, so the start of the prompt stays the same as answers are added. */
export async function listAnswersForPrompt(businessId: string) {
  const rows = await db
    .select({ question: questions.question, answer: questions.answer })
    .from(questions)
    .where(isAnswered(businessId))
    .orderBy(asc(questions.resolvedAt));
  return rows.map(({ question, answer }) => ({ question, answer: answer ?? "" }));
}

export async function getAnswersLength(businessId: string): Promise<number> {
  const [row] = await db
    .select({ length: answersLength })
    .from(questions)
    .where(isAnswered(businessId));
  return row!.length;
}

/** Without an answer it was dealt with once, and the agent learns nothing. False when the question is gone. */
export async function resolveQuestion(
  businessId: string,
  id: string,
  answer: string | null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const resolved = await tx
      .update(questions)
      .set({ answer, resolvedAt: now, updatedAt: now })
      .where(oneOf(businessId, id))
      .returning({ id: questions.id });

    const [total] = await tx
      .select({ length: answersLength })
      .from(questions)
      .where(isAnswered(businessId));
    if (answer && total!.length > ANSWERS_LIMIT) {
      throw new ApiError(
        409,
        "Your answers are at their limit. Shorten this one, or delete one you no longer need.",
      );
    }
    return resolved.length > 0;
  });
}

export async function deleteQuestion(businessId: string, id: string): Promise<void> {
  await db.delete(questions).where(oneOf(businessId, id));
}
