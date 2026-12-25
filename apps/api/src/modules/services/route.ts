import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import type { BusinessEnv } from "../../types.ts";
import {
  listServices,
  createService,
  updateService,
  deleteService,
} from "../../repositories/services.ts";
import { serviceDraftSchema } from "../../domain/schemas.ts";
import { serviceUpdateSchema } from "../../schemas.ts";
import { body, idParam } from "../../validate.ts";

const serviceNotFound = () => new ApiError(404, "That service isn't here any more.");

export const services = new Hono<BusinessEnv>()
  .get("/", async (c) => c.json(await listServices(c.get("business").id)))
  .post("/", body(serviceDraftSchema), async (c) =>
    c.json(await createService(c.get("business").id, c.req.valid("json")), 201),
  )
  .patch("/:id", idParam, body(serviceUpdateSchema), async (c) => {
    const updated = await updateService(
      c.get("business").id,
      c.req.valid("param").id,
      c.req.valid("json"),
    );
    if (!updated) throw serviceNotFound();
    return c.json(updated);
  })
  .delete("/:id", idParam, async (c) => {
    const id = c.req.valid("param").id;
    if (!(await deleteService(c.get("business").id, id))) throw serviceNotFound();
    return c.json({ id, deleted: true });
  });
