import { Hono } from "hono";
import { auth } from "@receptionist/core/auth.js";
import type { AppEnv, UserEnv } from "./types.js";
import { requireAgent, requireUser } from "./middleware/access.js";
import { health } from "./modules/health/route.js";
import { signIn } from "./modules/sign-in/route.js";
import { onboarding } from "./modules/onboarding/route.js";
import { metrics } from "./modules/metrics/route.js";
import { calls } from "./modules/calls/route.js";
import { escalations } from "./modules/escalations/route.js";
import { knowledge } from "./modules/knowledge/route.js";
import { appointments } from "./modules/appointments/route.js";
import { services } from "./modules/services/route.js";
import { settings } from "./modules/settings/route.js";
import { calendar } from "./modules/calendar/route.js";
import { telephony } from "./modules/telephony/route.js";
import { agent } from "./modules/agent/route.js";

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
