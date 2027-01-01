import { Hono } from "hono";
import { disclosureFor } from "../../domain/disclosure.ts";
import { env } from "../../env.ts";
import { recordingEnabled, storageConfigured } from "../../providers/storage.ts";
import { isOnLiveKitCloud } from "../../providers/livekit.ts";
import { sipAddress } from "../../providers/phone-line.ts";
import { updateBusiness } from "../../repositories/businesses.ts";
import { jobsWithNobody } from "../../repositories/integrations.ts";
import { getPhoneNumber } from "../../repositories/phone-numbers.ts";
import { listServices } from "../../repositories/services.ts";
import { updateSettingsSchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body } from "../../validate.ts";

export const settings = new Hono<BusinessEnv>()
  .get("/", async (c) => {
    const business = c.get("business");
    const [services, line] = await Promise.all([
      listServices(business.id),
      getPhoneNumber(business.id),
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
        phoneNumber: line && {
          number: line.e164,
          forwardedFrom: line.forwardedFrom,
          allowedAddresses: line.allowedAddresses,
          lastCallAt: line.lastCallAt,
        },
        calendarChosen: business.calendarAccountId !== null,
      },
      agent: {
        name: business.agentName,
        greeting: business.agentGreeting,
        farewell: business.agentFarewell,
        fallback: business.agentFallback,
      },
      sipAddress,
      /** On a server of your own, which would otherwise take a call from anybody's computer. */
      needsProviderAddresses: !isOnLiveKitCloud,
      /** What callers hear before the greeting today. */
      disclosure: disclosureFor(recordingEnabled(business)).text,
      keepCallsDays: env.KEEP_CALLS_DAYS,
      setup: {
        hoursSeen: business.hoursSeen,
        needsModels: jobsWithNobody(business).length > 0,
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
