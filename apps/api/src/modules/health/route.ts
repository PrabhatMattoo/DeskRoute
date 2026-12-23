import { Hono } from "hono";
import { pingDatabase } from "@receptionist/core/db/client.js";

export const health = new Hono().get("/", async (c) => {
  await pingDatabase();
  return c.json({ status: "ok" });
});
