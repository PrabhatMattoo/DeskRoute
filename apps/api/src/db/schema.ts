import {
  boolean,
  foreignKey,
  index,
  integer,
  uniqueIndex,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { DEFAULT_BOOKING_POLICY, DEFAULT_BUSINESS_HOURS } from "../domain/schemas.ts";
import type { BusinessHours } from "../domain/schemas.ts";
import { account, user } from "./auth-schema.ts";

export const callOutcomeEnum = pgEnum("call_outcome", [
  "answered",
  "booked",
  "question",
  "abandoned",
  "error",
]);

export const appointmentStatusEnum = pgEnum("appointment_status", [
  "requested",
  "confirmed",
  "cancelled",
]);

/** Whose AI models the agent can use with a key of the owner's. */
export const aiProviderEnum = pgEnum("ai_provider", [
  "deepgram",
  "elevenlabs",
  "cartesia",
  "openai",
  "anthropic",
  "google",
  "openrouter",
]);

export type AiProvider = (typeof aiProviderEnum.enumValues)[number];

export type CallOutcome = (typeof callOutcomeEnum.enumValues)[number];

/** A line of the conversation. It carries no timing, since the chat's does not line up with the recording. */
export type TranscriptEntry = { role: "user" | "assistant"; text: string };

/** A shop, and everything shaping how its agent answers. */
export const businesses = pgTable(
  "businesses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    industry: text("industry").notNull().default(""),
    timezone: text("timezone").notNull(),
    description: text("description").notNull().default(""),
    /** The voice that answers. A business has exactly one, so it needs no table. */
    agentName: text("agent_name").notNull().default(""),
    agentGreeting: text("agent_greeting").notNull().default(""),
    agentFarewell: text("agent_farewell").notNull().default(""),
    agentFallback: text("agent_fallback").notNull().default(""),
    /** Local wall clock read against `timezone`, so "we open at 9" survives DST. */
    businessHours: jsonb("business_hours")
      .$type<BusinessHours>()
      .notNull()
      .default(DEFAULT_BUSINESS_HOURS),
    minNoticeMinutes: integer("min_notice_minutes")
      .notNull()
      .default(DEFAULT_BOOKING_POLICY.minNoticeMinutes),
    maxAdvanceDays: integer("max_advance_days")
      .notNull()
      .default(DEFAULT_BOOKING_POLICY.maxAdvanceDays),
    /** The owner's preference. What happens is `recordingEnabled()`. */
    recordCalls: boolean("record_calls").notNull().default(false),
    /** Hours are valid from creation, so this cannot tick itself off from the data. */
    hoursSeen: boolean("hours_seen").notNull().default(false),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => user.id),
    /** The linked Google account that holds the calendar bookings go into. */
    calendarAccountId: uuid("calendar_account_id").references(() => account.id, {
      onDelete: "set null",
    }),
    calendarExternalId: text("calendar_external_id"),
    /** Where the last look at the calendar ended, as Google names it. Null asks for everything again. */
    calendarSyncToken: text("calendar_sync_token"),
    /** Who does each job of the agent's. A null provider is LiveKit, and a null model its first one. */
    speechToTextProvider: aiProviderEnum("speech_to_text_provider"),
    speechToTextModel: text("speech_to_text_model"),
    textToSpeechProvider: aiProviderEnum("text_to_speech_provider"),
    textToSpeechModel: text("text_to_speech_model"),
    voice: text("voice"),
    languageModelProvider: aiProviderEnum("language_model_provider"),
    languageModel: text("language_model"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  /** A job can only go to a provider whose key is saved, and that key can't be deleted under it. */
  (table) => {
    const savedKey: [AnyPgColumn, AnyPgColumn] = [
      integrations.businessId,
      integrations.provider,
    ];
    return [
      foreignKey({
        name: "businesses_speech_to_text_key_fk",
        columns: [table.id, table.speechToTextProvider],
        foreignColumns: savedKey,
      }),
      foreignKey({
        name: "businesses_text_to_speech_key_fk",
        columns: [table.id, table.textToSpeechProvider],
        foreignColumns: savedKey,
      }),
      foreignKey({
        name: "businesses_language_model_key_fk",
        columns: [table.id, table.languageModelProvider],
        foreignColumns: savedKey,
      }),
    ];
  },
);

/** Its own table, so a number changes without writing to the business. */
export const phoneNumbers = pgTable(
  "phone_numbers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** Globally unique: a number reaches exactly one business. */
    e164: text("e164").notNull().unique(),
    /** The number customers already had, whose calls are forwarded to this one. */
    forwardedFrom: text("forwarded_from"),
    /** Where the phone provider's calls come from. Null on LiveKit Cloud, where nobody is asked. */
    allowedAddresses: text("allowed_addresses").array(),
    /** Null until a call has proved that the number is connected. */
    lastCallAt: timestamp("last_call_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("phone_numbers_business_idx").on(table.businessId)],
);

/** The AI providers an owner has connected. Google's access and the phone number keep homes of their own. */
export const integrations = pgTable(
  "integrations",
  {
    businessId: uuid("business_id")
      .notNull()
      .references((): AnyPgColumn => businesses.id, { onDelete: "cascade" }),
    provider: aiProviderEnum("provider").notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.businessId, table.provider] })],
);

/** Somebody who phoned. */
export const callers = pgTable(
  "callers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    phoneNumber: text("phone_number").notNull(),
    name: text("name"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("callers_business_phone_unique").on(table.businessId, table.phoneNumber),
    index("callers_business_last_seen_idx").on(table.businessId, table.lastSeenAt),
  ],
);

export const calls = pgTable(
  "calls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    callerId: uuid("caller_id").references(() => callers.id, { onDelete: "set null" }),
    /** Null for a withheld number. Never a placeholder identity. */
    callerPhone: text("caller_phone"),
    roomName: text("room_name").notNull(),
    /** Made from the browser by the owner, and left out of every figure. */
    isTest: boolean("is_test").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    outcome: callOutcomeEnum("outcome"),
    transcript: jsonb("transcript").$type<TranscriptEntry[]>(),
    summary: text("summary"),
    /** The object key. The URL is presigned per request. */
    recordingKey: text("recording_key"),
    /** Which disclosure wording this caller heard, for a per-call penalty regime. */
    disclosureVersion: text("disclosure_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("calls_business_started_at_idx").on(table.businessId, table.startedAt),
  ],
);

/** What a caller asked and the agent could not answer. Once it has an answer, every later caller gets it. */
export const questions = pgTable(
  "questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    callId: uuid("call_id").references(() => calls.id, { onDelete: "set null" }),
    callerId: uuid("caller_id").references(() => callers.id, { onDelete: "set null" }),
    callerPhone: text("caller_phone"),
    /** An anonymous caller has no `callers` row, so the name lives here. */
    callerName: text("caller_name"),
    question: text("question").notNull(),
    answer: text("answer"),
    /** Null while it waits for the owner. Set without an answer, it was dealt with once and is never taught. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("questions_business_created_at_idx").on(table.businessId, table.createdAt),
    uniqueIndex("questions_call_question_dedup_idx")
      .on(table.callId, sql`lower(${table.question})`)
      .where(sql`${table.callId} IS NOT NULL`),
  ],
);

/** A table, so a booking points at a permanent id that survives a rename. */
export const services = pgTable(
  "services",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    price: text("price").notNull().default(""),
    description: text("description").notNull().default(""),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    /** Time the calendar holds either side that the caller never hears about. */
    bufferBeforeMinutes: integer("buffer_before_minutes").notNull().default(0),
    bufferAfterMinutes: integer("buffer_after_minutes").notNull().default(0),
    /** Plural from day one, empty for everyone today. */
    requiredResources: jsonb("required_resources")
      .$type<string[]>()
      .notNull()
      .default([]),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("services_business_position_idx").on(table.businessId, table.position),
    /** The agent names a service to book it, so one name reaches one row. */
    uniqueIndex("services_business_name_idx").on(
      table.businessId,
      sql`lower(trim(${table.name}))`,
    ),
  ],
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    callerId: uuid("caller_id").references(() => callers.id, { onDelete: "set null" }),
    /** The call it was made in, which may change it even when the caller's number is withheld. */
    callId: uuid("call_id").references(() => calls.id, { onDelete: "set null" }),
    callerPhone: text("caller_phone"),
    callerName: text("caller_name"),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
    /** The name as it stood at booking, so history survives a rename or a delete. */
    serviceName: text("service_name").notNull(),
    startTime: timestamp("start_time", { withTimezone: true }),
    endTime: timestamp("end_time", { withTimezone: true }),
    /** The padded block the calendar holds. What `appointments_no_overlap` guards. */
    blockStart: timestamp("block_start", { withTimezone: true }),
    blockEnd: timestamp("block_end", { withTimezone: true }),
    status: appointmentStatusEnum("status").notNull(),
    /** When Google Calendar last took it as it stands. Null while that is still to happen. */
    calendarWrittenAt: timestamp("calendar_written_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("appointments_business_start_time_idx").on(table.businessId, table.startTime),
  ],
);
