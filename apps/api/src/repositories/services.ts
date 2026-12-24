import { and, asc, eq, max } from "drizzle-orm";
import type { Service, ServiceDraft } from "../domain/schemas.ts";
import { ApiError } from "../api-error.ts";
import { db } from "../db/client.ts";
import { services } from "../db/schema.ts";
import { UNIQUE_VIOLATION, violates } from "../db/pg-error.ts";

/** The agent names a service to book it, so two rows cannot answer to one name. */
const duplicateName = (serviceName: string) =>
  new ApiError(409, `There's already a service called "${serviceName}".`);

const NAME_CONSTRAINT = "services_business_name_idx";

async function named<T>(serviceName: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (violates(err, UNIQUE_VIOLATION, NAME_CONSTRAINT)) {
      throw duplicateName(serviceName);
    }
    throw err;
  }
}

const serviceFields = {
  id: services.id,
  name: services.name,
  price: services.price,
  description: services.description,
  durationMinutes: services.durationMinutes,
  bufferBeforeMinutes: services.bufferBeforeMinutes,
  bufferAfterMinutes: services.bufferAfterMinutes,
  requiredResources: services.requiredResources,
} as const;

/** In display order, projected to what the prompt and the keyterm list need. */
export async function listServices(businessId: string): Promise<Service[]> {
  const rows = await db
    .select(serviceFields)
    .from(services)
    .where(eq(services.businessId, businessId))
    .orderBy(asc(services.position), asc(services.createdAt));

  return rows.map((row) => ({
    ...row,
    description: row.description || undefined,
  }));
}

export async function getService(
  businessId: string,
  id: string,
): Promise<Service | null> {
  const all = await listServices(businessId);
  return all.find((service) => service.id === id) ?? null;
}

export async function createService(
  businessId: string,
  draft: ServiceDraft,
): Promise<Service> {
  // Append rather than insert at zero: a new service showing up at the top of
  // someone's list is a small surprise nobody asked for.
  const [last] = await db
    .select({ value: max(services.position) })
    .from(services)
    .where(eq(services.businessId, businessId));

  const rows = await named(draft.name, () =>
    db
      .insert(services)
      .values({
        businessId,
        name: draft.name,
        price: draft.price,
        description: draft.description ?? "",
        durationMinutes: draft.durationMinutes,
        bufferBeforeMinutes: draft.bufferBeforeMinutes,
        bufferAfterMinutes: draft.bufferAfterMinutes,
        requiredResources: draft.requiredResources,
        position: (last?.value ?? -1) + 1,
      })
      .returning(serviceFields),
  );

  const row = rows[0]!;
  return { ...row, description: row.description || undefined };
}

export async function updateService(
  businessId: string,
  id: string,
  patch: Partial<ServiceDraft>,
): Promise<Service | null> {
  const rows = await named(patch.name ?? "", () =>
    db
      .update(services)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(services.id, id), eq(services.businessId, businessId)))
      .returning(serviceFields),
  );

  const row = rows[0];
  return row ? { ...row, description: row.description || undefined } : null;
}

/** Appointments survive: `service_id` is SET NULL and `service_name` holds the
 *  name as it stood at booking. */
export async function deleteService(businessId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(services)
    .where(and(eq(services.id, id), eq(services.businessId, businessId)))
    .returning({ id: services.id });

  return rows.length > 0;
}
