import { Hono } from "hono";
import type { BusinessEnv } from "../../types.ts";
import { listAppointments } from "../../repositories/appointments.ts";

export const appointments = new Hono<BusinessEnv>().get("/", async (c) =>
  c.json(await listAppointments(c.get("business").id)),
);
