import { Hono } from "hono";
import type { BusinessEnv } from "../../types.ts";
import { periodStart } from "../../domain/business-hours.ts";
import {
  countAfterHoursCalls,
  countCalls,
  countAbandonedCalls,
  countConfirmedBookings,
  countPendingEscalations,
} from "../../repositories/metrics.ts";
import { metricsQuerySchema } from "../../schemas.ts";
import { query } from "../../validate.ts";

export const metrics = new Hono<BusinessEnv>().get(
  "/",
  query(metricsQuerySchema),
  async (c) => {
    const { id: businessId, timezone, businessHours } = c.get("business");
    const since = periodStart(c.req.valid("query").period, timezone);

    const [
      totalCalls,
      confirmedBookings,
      pendingEscalations,
      abandonedCalls,
      afterHoursCalls,
    ] = await Promise.all([
      countCalls(businessId, since),
      countConfirmedBookings(businessId, since),
      countPendingEscalations(businessId),
      countAbandonedCalls(businessId, since),
      countAfterHoursCalls(businessId, since, businessHours, timezone),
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
