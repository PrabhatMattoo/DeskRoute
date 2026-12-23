import { Hono } from "hono";
import type { AppEnv } from "../../types.js";
import { periodStart } from "@receptionist/core/domain/business-hours.js";
import {
  countAfterHoursCalls,
  countCalls,
  countAbandonedCalls,
  countConfirmedBookings,
  countPendingEscalations,
  getHoursAndZone,
} from "@receptionist/core/repositories/metrics.js";
import { metricsQuerySchema } from "../../schemas.js";
import { query } from "../../validate.js";

export const metrics = new Hono<AppEnv>().get(
  "/",
  query(metricsQuerySchema),
  async (c) => {
    const agentId = c.get("agentId");
    const agent = await getHoursAndZone(agentId);
    if (!agent) return c.json({ error: "Agent not found" }, 404);
    const since = periodStart(c.req.valid("query").period, agent.timezone);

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
      countAfterHoursCalls(agentId, since, agent.businessHours, agent.timezone),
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
