import type { CallPass } from "./call-pass.ts";
import type { Business } from "./repositories/businesses.ts";

/** What `requireUser` leaves behind. */
export type UserEnv = { Variables: { userId: string } };

/** What `requireBusiness` adds to it. */
export type BusinessEnv = { Variables: UserEnv["Variables"] & { business: Business } };

/** What `requireCall` leaves behind. */
export type CallEnv = { Variables: { call: CallPass; business: Business } };
