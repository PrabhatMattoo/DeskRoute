import { Hono } from "hono";
import type { BusinessEnv } from "../../types.ts";
import { listKnowledge, deleteKnowledge } from "../../repositories/knowledge.ts";

export const knowledge = new Hono<BusinessEnv>()
  .get("/", async (c) => c.json(await listKnowledge(c.get("business").id)))
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    await deleteKnowledge(c.get("business").id, id);
    return c.json({ id, deleted: true });
  });
