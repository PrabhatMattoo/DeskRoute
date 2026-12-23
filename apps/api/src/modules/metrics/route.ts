import { Hono } from "hono";
import type { AppEnv } from "../../types.js";
import { periodStart } from "@receptionist/core/domain/business-hours.js";
import {
  countAfterHoursCalls,
  countCalls,
  countAbandonedCalls,
  countConfirmedBookings,
  countPendingEscalations,
} from "@receptionist/core/repositories/metrics.js";
import { metricsQuerySchema } from "../../schemas.js";
import { query } from "../../validate.js";

export const metrics = new Hono<AppEnv>().get(
  "/",
  query(metricsQuerySchema),
  async (c) => {
    const { id: agentId, timezone, businessHours } = c.get("agent");
    const since = periodStart(c.req.valid("query").period, timezone);

    const [
      totalCalls,
      confirmedBookings,
      pendingEscalations,
      abandonedCalls,
      afterHoursCalls,
    ] = await Promise.all([
      countCalls(agentId, since),
      countConfirmedBookings(agentId, since),
      countPendingEscalations(agentId),
      countAbandonedCalls(agentId, since),
      countAfterHoursCalls(agentId, since, businessHours, timezone),
    ]);

    return c.json({
      totalCalls,
      afterHoursCalls,
      confirmedBookings,
      pendingEscalations,
      abandonedCalls,
    });
  },
);
