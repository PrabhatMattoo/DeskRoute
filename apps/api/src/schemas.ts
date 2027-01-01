import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { z } from "zod";
import { aiProviderEnum, callOutcomeEnum } from "./db/schema.ts";
import { AI_JOBS } from "./domain/ai-providers.ts";
import { isOnLiveKitCloud } from "./providers/livekit.ts";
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
      name: shortText.trim().min(1, "Give the business a name.").optional(),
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

/** What it takes to hold a call. Everything else waits on the setup checklist. */
export const onboardingCreateSchema = z.object({
  name: shortText.min(1, "Give the business a name."),
  industry: shortText,
  timezone: ianaTimezone,
  agentProfile: agentProfileSchema,
});

const answerText = longText.trim().min(1, "Write an answer first.");

/** Null settles a question the owner dealt with in person, which the agent never learns. */
export const questionResolveSchema = z.object({ answer: answerText.nullable() });

export const answerEditSchema = z.object({ answer: answerText });

const writtenPhoneNumber = shortText.transform((written, ctx) => {
  const parsed = parsePhoneNumberFromString(written);
  if (parsed?.isValid()) return parsed.number;
  ctx.addIssue({
    code: "custom",
    message: "Enter the number with its country code, such as +1 503 555 0142.",
  });
  return z.NEVER;
});

/** Checked here, since LiveKit skips an address it can't read, and a list without any lets everybody in. */
const writtenAddresses = longText
  .transform((written) => written.split(/[\s,]+/).filter(Boolean))
  .pipe(
    z.array(
      z.union([z.ipv4(), z.cidrv4(), z.ipv6(), z.cidrv6()], {
        error: "Enter each address as numbers, such as 54.172.60.0/30.",
      }),
    ),
  );

export const phoneNumberSchema = z
  .object({
    number: writtenPhoneNumber,
    forwardedFrom: writtenPhoneNumber.nullable(),
    allowedAddresses: writtenAddresses.nullable(),
  })
  .refine(({ number, forwardedFrom }) => number !== forwardedFrom, {
    path: ["forwardedFrom"],
    message:
      "That's the number your agent answers. Enter the number customers call today, or leave the field blank.",
  })
  .refine(({ allowedAddresses }) => isOnLiveKitCloud || allowedAddresses?.length, {
    path: ["allowedAddresses"],
    message: "Enter the addresses your phone provider calls from.",
  });

export const calendarSelectSchema = z.object({
  accountId: z.uuid(),
  calendarId: shortText.min(1),
});

/** It travels in a header, which takes these characters and no others. */
const providerKey = z
  .string()
  .trim()
  .min(1, "Enter the API key.")
  .max(1_000, "An API key has at most 1,000 characters. Copy the key again.")
  .regex(
    /^[\x21-\x7e]*$/,
    "The key has a space or a character that keys don't use. Copy the key again.",
  );

const aiProvider = z.enum(aiProviderEnum.enumValues);

export const aiProviderParamSchema = z.object({ provider: aiProvider });

export const aiJobParamSchema = z.object({ job: z.enum(AI_JOBS) });

export const aiKeySchema = z.object({ key: providerKey });

/** No provider is LiveKit. */
export const aiOptionsQuerySchema = z.object({ provider: aiProvider.optional() });

/** No provider and no model gives the job back to LiveKit's first model. */
export const aiChoiceSchema = z.object({
  provider: aiProvider.nullable(),
  model: shortText.nullable(),
  voice: shortText.nullable(),
});

/* A query falls back to its default rather than refusing an unknown value. */

const period = z.enum(["today", "7d", "30d"]);

export const metricsQuerySchema = z.object({
  period: period.catch("30d").default("30d"),
});

export const callsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).catch(50).default(50),
  offset: z.coerce.number().int().min(0).catch(0).default(0),
  /** Part of a caller's name, their number or the summary. */
  search: shortText.optional().catch(undefined),
  outcome: z.enum(callOutcomeEnum.enumValues).optional().catch(undefined),
  period: period.optional().catch(undefined),
});

export const questionsQuerySchema = z.object({
  status: z.enum(["waiting", "answered"]).catch("waiting").default("waiting"),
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
