import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { questions } from "../db/schema.ts";
import { listAnswersForPrompt } from "../repositories/questions.ts";
import { makeBusiness, makeQuestion } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

async function setUp() {
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const resolve = (id: string, answer: string | null) =>
    send("POST", `/api/admin/questions/${id}/resolve`, { answer }, cookie);
  const edit = (id: string, answer: string) =>
    send("PATCH", `/api/admin/questions/${id}`, { answer }, cookie);
  const waiting = async () =>
    (await send("GET", "/api/admin/questions?status=waiting", undefined, cookie)).json();
  return { business, cookie, resolve, edit, waiting };
}

describe("a question", () => {
  it("teaches the agent once it is answered, until the answer is deleted", async () => {
    const { business, cookie, resolve, edit, waiting } = await setUp();
    const { id } = await makeQuestion(business.id, { question: "Gift cards?" });
    expect(await waiting()).toMatchObject([{ id }]);
    expect((await edit(id, "Yes.")).status).toBe(404);

    await resolve(id, "Yes.");
    // A page left open must not write over what is already answered.
    expect((await resolve(id, "No.")).status).toBe(404);
    expect(await waiting()).toEqual([]);
    expect(await listAnswersForPrompt(business.id)).toEqual([
      { question: "Gift cards?", answer: "Yes." },
    ]);

    await send("DELETE", `/api/admin/questions/${id}`, undefined, cookie);
    expect(await listAnswersForPrompt(business.id)).toEqual([]);
  });

  it("teaches nothing when the owner dealt with it in person", async () => {
    const { business, resolve, waiting } = await setUp();
    const { id } = await makeQuestion(business.id);

    expect((await resolve(id, null)).status).toBe(204);

    expect(await waiting()).toEqual([]);
    expect(await listAnswersForPrompt(business.id)).toEqual([]);
  });

  /** The start of the prompt is cached, so an answer that moved would cost every later call. */
  it("keeps its place in the prompt when its answer is edited", async () => {
    const { business, edit } = await setUp();
    const { id } = await makeQuestion(business.id, {
      question: "Is there parking?",
      answer: "No.",
      resolvedAt: new Date("2026-01-01"),
    });
    await makeQuestion(business.id, {
      question: "Gift cards?",
      answer: "Yes.",
      resolvedAt: new Date("2026-01-02"),
    });

    expect((await edit(id, "Behind the shop.")).status).toBe(204);

    expect(await listAnswersForPrompt(business.id)).toEqual([
      { question: "Is there parking?", answer: "Behind the shop." },
      { question: "Gift cards?", answer: "Yes." },
    ]);
  });

  /** Past the limit every reply on every call would slow down, and nothing would say why. */
  it("changes nothing when the answers together would be too long", async () => {
    const { business, resolve, edit } = await setUp();
    const resolvedAt = new Date();
    await makeQuestion(business.id, { answer: "x".repeat(15_900), resolvedAt });
    const answered = await makeQuestion(business.id, { answer: "Yes.", resolvedAt });
    const unanswered = await makeQuestion(business.id);
    const before = await db.select().from(questions);
    const tooLong = "x".repeat(100);

    expect((await resolve(unanswered.id, tooLong)).status).toBe(409);
    expect((await edit(answered.id, tooLong)).status).toBe(409);

    expect(await db.select().from(questions)).toEqual(before);
  });

  it("cannot be reached by another business", async () => {
    const { cookie, resolve, edit } = await setUp();
    const other = await makeBusiness();
    const theirWaiting = await makeQuestion(other.id);
    const theirAnswered = await makeQuestion(other.id, {
      answer: "Yes.",
      resolvedAt: new Date(),
    });

    expect((await resolve(theirWaiting.id, "No.")).status).toBe(404);
    expect((await edit(theirAnswered.id, "No.")).status).toBe(404);
    await send("DELETE", `/api/admin/questions/${theirAnswered.id}`, undefined, cookie);

    expect(await db.select().from(questions)).toEqual([theirWaiting, theirAnswered]);
  });
});
