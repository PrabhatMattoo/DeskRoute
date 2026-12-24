import { Hono } from "hono";
import { pingDatabase } from "../../db/client.ts";

export const health = new Hono().get("/", async (c) => {
  await pingDatabase();
  return c.json({ status: "ok" });
});
