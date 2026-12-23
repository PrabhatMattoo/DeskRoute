import type { Context } from "hono";

/** What `requireUser` leaves behind. */
export type UserEnv = { Variables: { userId: string } };

export type AppVariables = UserEnv["Variables"] & { agentId: string };
export type AppEnv = { Variables: AppVariables };
export type AppContext = Context<AppEnv>;
