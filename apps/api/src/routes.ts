import { Hono } from "hono";
import { auth } from "./auth.ts";
import type { BusinessEnv, UserEnv } from "./types.ts";
import {
  requireAgent,
  requireBusiness,
  requireCall,
  requireUser,
} from "./middleware/access.ts";
import { health } from "./modules/health/route.ts";
import { signIn } from "./modules/sign-in/route.ts";
import { onboarding } from "./modules/onboarding/route.ts";
import { metrics } from "./modules/metrics/route.ts";
import { calls } from "./modules/calls/route.ts";
import { questions } from "./modules/questions/route.ts";
import { appointments } from "./modules/appointments/route.ts";
import { services } from "./modules/services/route.ts";
import { settings } from "./modules/settings/route.ts";
import { calendar } from "./modules/calendar/route.ts";
import { integrations } from "./modules/integrations/route.ts";
import { phoneNumber } from "./modules/phone-number/route.ts";
import { testSession } from "./modules/test-session/route.ts";
import { duringCall, openCall } from "./modules/agent/route.ts";

const publicRoutes = new Hono()
  .route("/health", health)
  .route("/sign-in", signIn)
  .all("/auth/*", (c) => auth.handler(c.req.raw));

const signedInRoutes = new Hono<UserEnv>().use(requireUser).route("/", onboarding);

const businessRoutes = new Hono<BusinessEnv>()
  .use(requireUser, requireBusiness)
  .route("/metrics", metrics)
  .route("/calls", calls)
  .route("/questions", questions)
  .route("/appointments", appointments)
  .route("/services", services)
  .route("/settings", settings)
  .route("/calendar", calendar)
  .route("/integrations", integrations)
  .route("/phone-number", phoneNumber)
  .route("/test-session", testSession);

const agentRoutes = new Hono()
  .route("/calls", new Hono().use(requireAgent).route("/", openCall))
  .route("/call", new Hono().use(requireCall).route("/", duringCall));

/** A route joins one of the four groups, and the group carries the check. */
export const routes = new Hono()
  .route("/", publicRoutes)
  .route("/onboarding", signedInRoutes)
  .route("/admin", businessRoutes)
  .route("/agent", agentRoutes);

export type AppRoutes = typeof routes;
