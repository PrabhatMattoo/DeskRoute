import { describe, expect, it } from "vitest";
import { listServices } from "@receptionist/core/repositories/services.ts";
import { makeAgent, makeService } from "@receptionist/core/tests/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

describe("changing a service", () => {
  it("changes only what was sent", async () => {
    const { ownerId, cookie } = await signUpOwner();
    const agent = await makeAgent({ ownerId });
    const before = await makeService(agent.id, {
      price: "$120",
      durationMinutes: 90,
      bufferAfterMinutes: 15,
    });

    const res = await send(
      "PATCH",
      `/api/admin/services/${before.id}`,
      { name: "Colour" },
      cookie,
    );

    expect(res.status).toBe(200);
    expect(await listServices(agent.id)).toMatchObject([
      { name: "Colour", price: "$120", durationMinutes: 90, bufferAfterMinutes: 15 },
    ]);
  });
});
