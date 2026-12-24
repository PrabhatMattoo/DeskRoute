import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import {
  createBusiness,
  addPhoneNumber,
  getBusinessByOwner,
} from "../../repositories/businesses.ts";
import {
  searchPhoneNumbers,
  purchasePhoneNumber,
  releasePhoneNumber,
} from "../../providers/telephony.ts";
import { log } from "../../log.ts";
import type { UserEnv } from "../../types.ts";
import { areaCodeQuerySchema, onboardingCreateSchema } from "../../schemas.ts";
import { body, query } from "../../validate.ts";

export const onboarding = new Hono<UserEnv>()
  /** Outside requireBusiness, which 404s exactly when the answer is no. */
  .get("/session", async (c) =>
    c.json({ onboarded: (await getBusinessByOwner(c.get("userId"))) !== null }),
  )
  .get("/phone/search", query(areaCodeQuerySchema), async (c) =>
    c.json(await searchPhoneNumbers(c.req.valid("query").areaCode)),
  )
  .post("/", body(onboardingCreateSchema), async (c) => {
    const ownerId = c.get("userId");
    const { phoneNumber, agentProfile, ...details } = c.req.valid("json");

    // Checked before the purchase, so a double submit cannot cost a number.
    if (await getBusinessByOwner(ownerId)) {
      throw new ApiError(409, "This account already has a business set up.");
    }

    const purchased = await purchasePhoneNumber(phoneNumber);
    try {
      const business = await createBusiness({
        ownerId,
        agentName: agentProfile.name,
        agentGreeting: agentProfile.greeting,
        agentFarewell: agentProfile.farewell,
        agentFallback: agentProfile.fallback,
        ...details,
      });
      await addPhoneNumber({
        businessId: business.id,
        e164: purchased.e164_format,
        provider: "livekit",
      });
    } catch (err) {
      await releasePhoneNumber(purchased.e164_format).catch((e: unknown) =>
        log.error({ err: e }, "Could not release the number"),
      );
      throw err;
    }

    return c.json({ ok: true });
  });
