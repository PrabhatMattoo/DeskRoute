import { Hono } from "hono";
import { auth } from "@receptionist/core/auth.ts";
import type { AppEnv, UserEnv } from "./types.ts";
import { requireAgent, requireUser } from "./middleware/access.ts";
import { health } from "./modules/health/route.ts";
import { signIn } from "./modules/sign-in/route.ts";
import { onboarding } from "./modules/onboarding/route.ts";
import { metrics } from "./modules/metrics/route.ts";
import { calls } from "./modules/calls/route.ts";
import { escalations } from "./modules/escalations/route.ts";
import { knowledge } from "./modules/knowledge/route.ts";
import { appointments } from "./modules/appointments/route.ts";
import { services } from "./modules/services/route.ts";
import { settings } from "./modules/settings/route.ts";
import { calendar } from "./modules/calendar/route.ts";
import { telephony } from "./modules/telephony/route.ts";
import { agent } from "./modules/agent/route.ts";

const publicRoutes = new Hono()
  .route("/health", health)
  .route("/sign-in", signIn)
  .all("/auth/*", (c) => auth.handler(c.req.raw));

const signedInRoutes = new Hono<UserEnv>().use(requireUser).route("/", onboarding);

const businessRoutes = new Hono<AppEnv>()
  .use(requireUser, requireAgent)
  .route("/metrics", metrics)
  .route("/calls", calls)
  .route("/escalations", escalations)
  .route("/knowledge", knowledge)
  .route("/appointments", appointments)
  .route("/services", services)
  .route("/settings", settings)
  .route("/calendar", calendar)
  .route("/phone", telephony)
  .route("/agent", agent);

/** A route joins one of the three groups, and the group carries the check. */
export const routes = new Hono()
  .route("/", publicRoutes)
  .route("/onboarding", signedInRoutes)
  .route("/admin", businessRoutes);

export type AppRoutes = typeof routes;
