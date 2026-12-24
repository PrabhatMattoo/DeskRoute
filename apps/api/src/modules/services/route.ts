import { Hono } from "hono";
import { ApiError } from "@receptionist/core/api-error.ts";
import type { AppEnv } from "../../types.ts";
import {
  listServices,
  createService,
  updateService,
  deleteService,
} from "@receptionist/core/repositories/services.ts";
import { serviceDraftSchema } from "@receptionist/shared";
import { serviceUpdateSchema } from "../../schemas.ts";
import { body } from "../../validate.ts";

const serviceNotFound = () => new ApiError(404, "That service isn't here any more.");

export const services = new Hono<AppEnv>()
  .get("/", async (c) => c.json(await listServices(c.get("agent").id)))
  .post("/", body(serviceDraftSchema), async (c) =>
    c.json(await createService(c.get("agent").id, c.req.valid("json")), 201),
  )
  .patch("/:id", body(serviceUpdateSchema), async (c) => {
    const updated = await updateService(
      c.get("agent").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!updated) throw serviceNotFound();
    return c.json(updated);
  })
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    if (!(await deleteService(c.get("agent").id, id))) throw serviceNotFound();
    return c.json({ id, deleted: true });
  });
