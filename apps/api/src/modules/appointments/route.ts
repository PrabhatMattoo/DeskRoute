import { Hono } from "hono";
import type { AppEnv } from "../../types.ts";
import { listAppointments } from "@receptionist/core/repositories/appointments.ts";

export const appointments = new Hono<AppEnv>().get("/", async (c) =>
  c.json(await listAppointments(c.get("agent").id)),
);
