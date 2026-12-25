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
  const waiting = async () =>
    (await send("GET", "/api/admin/questions?status=waiting", undefined, cookie)).json();
  return { business, cookie, resolve, waiting };
}

describe("a question", () => {
  it("teaches the agent once it is answered, until the answer is deleted", async () => {
    const { business, cookie, resolve, waiting } = await setUp();
    const { id } = await makeQuestion(business.id, { question: "Gift cards?" });
    expect(await waiting()).toMatchObject([{ id }]);

    await resolve(id, "Yes.");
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

  /** Past the limit every reply on every call would slow down, and nothing would say why. */
  it("is not taught once the answers together are too long, and stays waiting", async () => {
    const { business, resolve, waiting } = await setUp();
    await makeQuestion(business.id, {
      answer: "x".repeat(15_990),
      resolvedAt: new Date(),
    });
    const { id } = await makeQuestion(business.id);

    expect((await resolve(id, "Yes, behind the shop.")).status).toBe(409);
    expect(await waiting()).toMatchObject([{ id }]);
  });

  it("cannot be reached by another business", async () => {
    const { cookie, resolve } = await setUp();
    const theirs = await makeQuestion((await makeBusiness()).id);

    expect((await resolve(theirs.id, "Yes.")).status).toBe(404);
    await send("DELETE", `/api/admin/questions/${theirs.id}`, undefined, cookie);

    expect(await db.select().from(questions)).toMatchObject([{ resolvedAt: null }]);
  });
});
