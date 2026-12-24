import { describe, expect, it } from "vitest";
import { listServices } from "../repositories/services.ts";
import { makeBusiness, makeService } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

const HAIRCUT = {
  name: "Haircut",
  price: "$45",
  durationMinutes: 30,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  requiredResources: [],
};

async function setUp() {
  const { ownerId, cookie } = await signUpOwner();
  const business = await makeBusiness({ ownerId });
  const change = (id: string, patch: Record<string, unknown>) =>
    send("PATCH", `/api/admin/services/${id}`, patch, cookie);
  return { business, cookie, change };
}

describe("a service", () => {
  it("changes only in what was sent", async () => {
    const { business, change } = await setUp();
    const { id } = await makeService(business.id, {
      price: "$120",
      durationMinutes: 90,
      bufferAfterMinutes: 15,
    });

    expect((await change(id, { name: "Colour" })).status).toBe(200);
    expect(await listServices(business.id)).toMatchObject([
      { name: "Colour", price: "$120", durationMinutes: 90, bufferAfterMinutes: 15 },
    ]);
  });

  /** The agent books by name, so one name reaches one service. */
  it("cannot take a name in use, whatever its case or spacing", async () => {
    const { business, cookie, change } = await setUp();
    await makeService(business.id, HAIRCUT);
    const colour = await makeService(business.id, { name: "Colour" });

    const added = await send(
      "POST",
      "/api/admin/services",
      { ...HAIRCUT, name: " haircut " },
      cookie,
    );

    expect(added.status).toBe(409);
    expect((await change(colour.id, { name: "HAIRCUT" })).status).toBe(409);
  });
});
