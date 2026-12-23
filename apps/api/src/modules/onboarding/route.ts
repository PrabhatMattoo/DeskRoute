import { Hono } from "hono";
import {
  createAgent,
  addPhoneNumber,
  resolveAgentByClerkUserId,
} from "@receptionist/core/repositories/agents.js";
import {
  replaceServices,
  DuplicateServiceName,
} from "@receptionist/core/repositories/services.js";
import {
  searchPhoneNumbers,
  purchasePhoneNumber,
  releasePhoneNumber,
  InvalidAreaCode,
} from "@receptionist/core/providers/telephony.js";
import type { UserEnv } from "../../types.js";
import { clerkAuth, requireUser } from "../../middleware/auth.js";
import { areaCodeQuerySchema, onboardingCreateSchema } from "../../schemas.js";
import { body, query } from "../../validate.js";

export const onboarding = new Hono<UserEnv>()
  .use("*", clerkAuth, requireUser)
  /** Outside requireAgent, which 404s exactly when the answer is no. */
  .get("/session", async (c) => {
    return c.json({ onboarded: !!(await resolveAgentByClerkUserId(c.get("userId"))) });
  })
  .get("/phone/search", query(areaCodeQuerySchema), async (c) => {
    try {
      return c.json(await searchPhoneNumbers(c.req.valid("query").areaCode));
    } catch (err) {
      if (err instanceof InvalidAreaCode) return c.json({ message: err.message }, 400);
      throw err;
    }
  })
  .post("/", body(onboardingCreateSchema), async (c) => {
    const userId = c.get("userId");
    const { phoneNumber, services, name, agentProfile, ...agentData } =
      c.req.valid("json");

    // Checked before the purchase, so a double submit cannot cost a number.
    if (await resolveAgentByClerkUserId(userId)) {
      return c.json({ message: "This account already has a business set up." }, 409);
    }

    const purchased = await purchasePhoneNumber(phoneNumber);
    try {
      const agent = await createAgent({
        clerkUserId: userId,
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
    } catch (dbErr) {
      await releasePhoneNumber(purchased.e164_format).catch((e: unknown) =>
        console.error("[onboarding] rollback release failed:", e),
      );
      if (dbErr instanceof DuplicateServiceName) {
        return c.json({ message: dbErr.message }, 409);
      }
      throw dbErr;
    }

    return c.json({ ok: true });
  });
