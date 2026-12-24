import { Hono } from "hono";
import type { AppEnv } from "../../types.ts";
import {
  listKnowledge,
  deleteKnowledge,
} from "@receptionist/core/repositories/knowledge.ts";

export const knowledge = new Hono<AppEnv>()
  .get("/", async (c) => c.json(await listKnowledge(c.get("agent").id)))
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    await deleteKnowledge(id, c.get("agent").id);
    return c.json({ id, deleted: true });
  });
