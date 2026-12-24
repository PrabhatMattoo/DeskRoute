import { describe, expect, it } from "vitest";
import { db } from "../db/client.ts";
import { escalations, knowledgeItems } from "../db/schema.ts";
import { makeBusiness, makeEscalation } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

async function setUp() {
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const answer = (id: string) =>
    send("POST", `/api/admin/escalations/${id}/resolve`, { answer: "Yes." }, cookie);
  return { business, cookie, answer };
}

describe("answering a question", () => {
  it("teaches the agent, and deleting the answer asks the question again", async () => {
    const { business, cookie, answer } = await setUp();
    const { id } = await makeEscalation(business.id, { question: "Gift cards?" });

    await answer(id);
    const [item] = await db.select().from(knowledgeItems);
    expect(item).toMatchObject({ question: "Gift cards?", answer: "Yes." });
    expect(await db.select().from(escalations)).toMatchObject([{ status: "resolved" }]);

    await send("DELETE", `/api/admin/knowledge/${item!.id}`, undefined, cookie);
    expect(await db.select().from(knowledgeItems)).toEqual([]);
    expect(await db.select().from(escalations)).toMatchObject([
      { status: "pending", answer: null, resolvedAt: null },
    ]);
  });

  it("cannot reach another business's question or answer", async () => {
    const { cookie, answer } = await setUp();
    const other = await makeBusiness();
    const theirs = await makeEscalation(other.id);
    const [item] = await db
      .insert(knowledgeItems)
      .values({ businessId: other.id, question: "Parking?", answer: "No." })
      .returning();

    expect((await answer(theirs.id)).status).toBe(404);
    await send("DELETE", `/api/admin/knowledge/${item!.id}`, undefined, cookie);

    expect(await db.select().from(escalations)).toMatchObject([{ status: "pending" }]);
    expect(await db.select().from(knowledgeItems)).toHaveLength(1);
  });
});
