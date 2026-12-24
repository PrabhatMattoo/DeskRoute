import type { Service } from "@receptionist/shared";
import type { Slot } from "@receptionist/core/domain/scheduling.ts";
import type { AgentConfig } from "@receptionist/core/repositories/agents.ts";
import type { CallerRow } from "@receptionist/core/repositories/callers.ts";
import type { KnowledgeEntry } from "./prompt.ts";

export type CallState = {
  wasBooked: boolean;
  wasEscalated: boolean;
};

/** A slot the agent offered, with the service it was computed for. */
export type HeldSlot = { slot: Slot; service: Service };

/** Opaque handles, so the model never invents a time and books only what was offered. */
export type SlotStore = {
  held: Map<string, HeldSlot>;
  nextId: number;
};

export type AgentDeps = {
  agent: AgentConfig;
  /** Cached with the agent, because slot generation needs their durations. */
  services: Service[];
  caller: CallerRow | null; // null briefly during greeting; populated before any tool can fire
  /** null when the caller withheld their number — see agent/caller.ts. */
  callerPhone: string | null;
  callId: string; // generated locally via crypto.randomUUID() — never empty
  /** True once the `calls` row exists. Whatever points at that row waits for it. Never rejects. */
  callRowReady: Promise<boolean>;
  /** Null when Google no longer lets DeskRoute into the calendar. */
  getGoogleToken: () => Promise<string | null>;
  /** The calendar bookings go into, or null when none has been chosen. */
  calendarExternalId: string | null;
  /** The agent's whole knowledge base, inlined into the system prompt. */
  knowledge: KnowledgeEntry[];
  callState: CallState;
  slots: SlotStore;
};
