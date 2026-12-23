import { z } from "zod";
import {
  agentProfileSchema,
  agentSetupSchema,
  bookingPolicySchema,
  businessHoursSchema,
  longText,
  serviceDraftSchema,
  shortText,
} from "@receptionist/shared";

/** An unknown zone would throw inside the call, where every date is formatted with it. */
const ianaTimezone = shortText.refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { message: "That timezone isn't known. Choose one from the list." },
);

export const serviceUpdateSchema = serviceDraftSchema.partial();

export const updateSettingsSchema = z.object({
  business: z
    .object({
      name: shortText.optional(),
      industry: shortText.optional(),
      timezone: ianaTimezone.optional(),
      description: longText.optional(),
      businessHours: businessHoursSchema.optional(),
      bookingPolicy: bookingPolicySchema.optional(),
      recordCalls: z.boolean().optional(),
    })
    .optional(),
  setup: agentSetupSchema.partial().optional(),
  agent: agentProfileSchema.partial().optional(),
});

/** What it takes to answer a phone. Services and description belong to the
 *  setup checklist, and are accepted here for an import that sends them. */
export const onboardingCreateSchema = z.object({
  name: shortText.min(1, "Give the business a name."),
  industry: shortText,
  description: longText.default(""),
  services: z.array(serviceDraftSchema).max(100).default([]),
  timezone: ianaTimezone.default("UTC"),
  agentProfile: agentProfileSchema.optional(),
  phoneNumber: shortText.min(1, "Choose a number first."),
});

export const escalationResolveSchema = z.object({
  answer: longText.min(1, "Write an answer first."),
});

export const phoneProvisionSchema = z.object({
  phoneNumber: shortText.min(1, "Choose a number first."),
});

export const calendarSelectSchema = z.object({
  accountId: z.string().uuid(),
  calendarId: shortText.min(1),
});

/* A query falls back to its default rather than refusing an unknown value. */

export const metricsQuerySchema = z.object({
  period: z.enum(["today", "7d", "30d"]).catch("30d").default("30d"),
});

export const callsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).catch(50).default(50),
  offset: z.coerce.number().int().min(0).catch(0).default(0),
});

export const escalationsQuerySchema = z.object({
  status: z.enum(["pending", "resolved"]).catch("pending").default("pending"),
});

export const areaCodeQuerySchema = z.object({
  areaCode: shortText.optional(),
});
