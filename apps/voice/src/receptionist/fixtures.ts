import type { AgentDeps } from "./deps.ts";
import type { AgentConfig } from "@receptionist/core/repositories/agents.ts";
import { AGENT_PROFILE, SERVICES } from "@receptionist/core/tests/factories.ts";
import { DEFAULT_BUSINESS_HOURS, DEFAULT_BOOKING_POLICY } from "@receptionist/shared";

/** Pure fixtures, no database. `factories.ts` is the integration equivalent. */

export function makeAgentConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    businessName: "Test Business",
    industry: "Pet services",
    timezone: "America/New_York",
    description: "A test business.",
    personaName: AGENT_PROFILE.name,
    greeting: AGENT_PROFILE.greeting,
    farewell: AGENT_PROFILE.farewell,
    fallback: AGENT_PROFILE.fallback,
    businessHours: DEFAULT_BUSINESS_HOURS,
    minNoticeMinutes: DEFAULT_BOOKING_POLICY.minNoticeMinutes,
    maxAdvanceDays: DEFAULT_BOOKING_POLICY.maxAdvanceDays,
    // Matches the column default: recording on unless an agent turns it off.
    recordCalls: true,
    checklistDismissed: false,
    hoursSeen: false,
    ownerId: "44444444-4444-4444-4444-444444444444",
    calendarAccountId: null,
    calendarExternalId: null,
    ...overrides,
  };
}

export function makeAgentDeps(overrides: Partial<AgentDeps> = {}): AgentDeps {
  return {
    agent: makeAgentConfig(),
    services: SERVICES,
    caller: null,
    callerPhone: "+14155550123",
    callId: "22222222-2222-2222-2222-222222222222",
    getGoogleToken: async () => null,
    calendarExternalId: null,
    knowledge: [],
    // Fixtures default to the row already existing, which is the normal case.
    callRowReady: Promise.resolve(true),
    callState: { wasBooked: false, wasEscalated: false },
    slots: { held: new Map(), nextId: 1 },
    ...overrides,
  };
}
