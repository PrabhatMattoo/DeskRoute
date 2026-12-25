import { z } from "zod";
import { callOutcomeEnum } from "./db/schema.ts";
import {
  agentProfileSchema,
  agentSetupSchema,
  bookingPolicySchema,
  businessHoursSchema,
  longText,
  serviceDraftSchema,
  shortText,
  timeString,
} from "./domain/schemas.ts";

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

/** What it takes to answer a phone. Everything else waits on the setup checklist. */
export const onboardingCreateSchema = z.object({
  name: shortText.min(1, "Give the business a name."),
  industry: shortText,
  timezone: ianaTimezone,
  agentProfile: agentProfileSchema,
  phoneNumber: shortText.min(1, "Choose a number first."),
});

/** Null settles a question the owner dealt with in person, which the agent never learns. */
export const questionResolveSchema = z.object({
  answer: longText.trim().min(1, "Write an answer first.").nullable(),
});

export const calendarSelectSchema = z.object({
  accountId: z.uuid(),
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

export const questionsQuerySchema = z.object({
  status: z.enum(["waiting", "answered"]).catch("waiting").default("waiting"),
});

export const areaCodeQuerySchema = z.object({
  areaCode: shortText.optional(),
});

/* What the agent sends during a call. */

const spokenName = shortText.trim().nullable();

const openedIn = { callId: z.uuid(), roomName: shortText };

export const callOpenSchema = z.union([
  z.object({
    ...openedIn,
    dialledNumber: z.e164(),
    callerPhone: z.e164().nullable(),
  }),
  z.object({ ...openedIn, testBusinessId: z.uuid() }),
]);

export const callerNameSchema = z.object({ name: shortText.trim().min(1) });

export const questionSchema = z.object({
  question: longText.trim().min(1),
  callerName: spokenName,
});

export const availabilityQuerySchema = z.object({
  serviceId: z.uuid(),
  date: z.iso.date().optional(),
  partOfDay: z.enum(["morning", "afternoon", "evening"]).optional(),
  time: timeString.optional(),
  /** The appointment being moved, whose own time does not stand in its way. */
  movingId: z.uuid().optional(),
});

export const appointmentsOnQuerySchema = z.object({ date: z.iso.date() });

export const moveSchema = z.object({ serviceId: z.uuid(), start: z.iso.datetime() });

export const bookingSchema = moveSchema.extend({ id: z.uuid(), callerName: spokenName });

export const callEndSchema = z.object({
  outcome: z.enum(callOutcomeEnum.enumValues),
  transcript: z
    .array(
      z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(20_000) }),
    )
    .max(5_000),
});

export const callSummarySchema = z.object({ summary: longText.trim().min(1) });
