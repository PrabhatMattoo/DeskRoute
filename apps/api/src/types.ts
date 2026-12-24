import type { AgentConfig } from "@receptionist/core/repositories/agents.ts";

/** What `requireUser` leaves behind. */
export type UserEnv = { Variables: { userId: string } };

/** What `requireAgent` adds to it. */
export type AppEnv = { Variables: UserEnv["Variables"] & { agent: AgentConfig } };
