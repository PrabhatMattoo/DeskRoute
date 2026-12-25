import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { createBusiness, getBusinessByOwner } from "../../repositories/businesses.ts";
import type { UserEnv } from "../../types.ts";
import { onboardingCreateSchema } from "../../schemas.ts";
import { body } from "../../validate.ts";

export const onboarding = new Hono<UserEnv>()
  /** Outside requireBusiness, which 404s exactly when the answer is no. */
  .get("/session", async (c) =>
    c.json({ onboarded: (await getBusinessByOwner(c.get("userId"))) !== null }),
  )
  .post("/", body(onboardingCreateSchema), async (c) => {
    const ownerId = c.get("userId");
    const { agentProfile, ...details } = c.req.valid("json");

    if (await getBusinessByOwner(ownerId)) {
      throw new ApiError(409, "This account already has a business set up.");
    }

    await createBusiness({
      ownerId,
      agentName: agentProfile.name,
      agentGreeting: agentProfile.greeting,
      agentFarewell: agentProfile.farewell,
      agentFallback: agentProfile.fallback,
      ...details,
    });
    return c.json({ ok: true });
  });
