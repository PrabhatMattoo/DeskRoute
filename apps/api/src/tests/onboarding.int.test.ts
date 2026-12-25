import { expect, it } from "vitest";
import { db } from "../db/client.ts";
import { businesses } from "../db/schema.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

/** Swapped words would only be heard on a call, and a second business would never be seen. */
it("sets up one business, with each of the agent's phrases where it is said", async () => {
  const { ownerId, cookie } = await signUpOwner();
  const finish = () =>
    send(
      "POST",
      "/api/onboarding",
      {
        name: "Bright Smiles",
        industry: "Dental",
        timezone: "America/Chicago",
        agentProfile: {
          name: "Riley",
          greeting: "How can I help?",
          farewell: "Goodbye.",
          fallback: "I will pass it on.",
        },
      },
      cookie,
    );

  expect((await finish()).status).toBe(200);
  expect((await finish()).status).toBe(409);

  expect(await db.select().from(businesses)).toMatchObject([
    {
      ownerId,
      agentName: "Riley",
      agentGreeting: "How can I help?",
      agentFarewell: "Goodbye.",
      agentFallback: "I will pass it on.",
    },
  ]);
});
