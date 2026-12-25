import { Hono } from "hono";
import { disclosureFor } from "../../domain/disclosure.ts";
import { recordingEnabled, storageConfigured } from "../../providers/storage.ts";
import { updateBusiness, listPhoneNumbers } from "../../repositories/businesses.ts";
import { ANSWERS_LIMIT, getAnswersLength } from "../../repositories/questions.ts";
import { listServices } from "../../repositories/services.ts";
import { updateSettingsSchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body } from "../../validate.ts";

export const settings = new Hono<BusinessEnv>()
  .get("/", async (c) => {
    const business = c.get("business");
    const [services, numbers, answersLength] = await Promise.all([
      listServices(business.id),
      listPhoneNumbers(business.id),
      getAnswersLength(business.id),
    ]);

    return c.json({
      business: {
        name: business.name,
        industry: business.industry,
        timezone: business.timezone,
        description: business.description,
        services,
        businessHours: business.businessHours,
        bookingPolicy: {
          minNoticeMinutes: business.minNoticeMinutes,
          maxAdvanceDays: business.maxAdvanceDays,
        },
        recordCalls: business.recordCalls,
        storageConfigured,
        phoneNumber: numbers[0]?.e164 ?? null,
        calendarChosen: business.calendarAccountId !== null,
      },
      agent: {
        name: business.agentName,
        greeting: business.agentGreeting,
        farewell: business.agentFarewell,
        fallback: business.agentFallback,
      },
      /** What callers hear before the greeting today. */
      disclosure: disclosureFor(recordingEnabled(business)).text,
      /** In characters. The agent reads every answer at the start of every call. */
      answers: { used: answersLength, limit: ANSWERS_LIMIT },
      setup: {
        checklistDismissed: business.checklistDismissed,
        hoursSeen: business.hoursSeen,
      },
    });
  })
  .patch("/", body(updateSettingsSchema), async (c) => {
    const { business = {}, agent = {}, setup = {} } = c.req.valid("json");
    // A field left out stays undefined, which Drizzle leaves alone.
    await updateBusiness(c.get("business").id, {
      name: business.name,
      industry: business.industry,
      timezone: business.timezone,
      description: business.description,
      businessHours: business.businessHours,
      recordCalls: business.recordCalls,
      ...business.bookingPolicy,
      agentName: agent.name,
      agentGreeting: agent.greeting,
      agentFarewell: agent.farewell,
      agentFallback: agent.fallback,
      ...setup,
    });
    return c.json({ updated: true });
  });
