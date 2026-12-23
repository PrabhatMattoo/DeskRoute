import { Hono } from "hono";
import { ApiError } from "@receptionist/core/api-error.js";
import {
  createAgent,
  addPhoneNumber,
  getAgentByOwner,
} from "@receptionist/core/repositories/agents.js";
import { replaceServices } from "@receptionist/core/repositories/services.js";
import {
  searchPhoneNumbers,
  purchasePhoneNumber,
  releasePhoneNumber,
} from "@receptionist/core/providers/telephony.js";
import type { UserEnv } from "../../types.js";
import { areaCodeQuerySchema, onboardingCreateSchema } from "../../schemas.js";
import { body, query } from "../../validate.js";

export const onboarding = new Hono<UserEnv>()
  /** Outside requireAgent, which 404s exactly when the answer is no. */
  .get("/session", async (c) =>
    c.json({ onboarded: (await getAgentByOwner(c.get("userId"))) !== null }),
  )
  .get("/phone/search", query(areaCodeQuerySchema), async (c) =>
    c.json(await searchPhoneNumbers(c.req.valid("query").areaCode)),
  )
  .post("/", body(onboardingCreateSchema), async (c) => {
    const ownerId = c.get("userId");
    const { phoneNumber, services, name, agentProfile, ...agentData } =
      c.req.valid("json");

    // Checked before the purchase, so a double submit cannot cost a number.
    if (await getAgentByOwner(ownerId)) {
      throw new ApiError(409, "This account already has a business set up.");
    }

    const purchased = await purchasePhoneNumber(phoneNumber);
    try {
      const agent = await createAgent({
        ownerId,
        businessName: name,
        personaName: agentProfile?.name,
        greeting: agentProfile?.greeting,
        farewell: agentProfile?.farewell,
        fallback: agentProfile?.fallback,
        ...agentData,
      });
      await addPhoneNumber({
        agentId: agent.id,
        e164: purchased.e164_format,
        provider: "livekit",
      });
      if (services.length > 0) await replaceServices(agent.id, services);
    } catch (err) {
      await releasePhoneNumber(purchased.e164_format).catch((e: unknown) =>
        console.error("[onboarding] rollback release failed:", e),
      );
      throw err;
    }

    return c.json({ ok: true });
  });
