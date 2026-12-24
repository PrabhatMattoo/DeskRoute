import { describe, expect, it } from "vitest";
import { getBusinessById } from "../repositories/businesses.ts";
import { makeBusiness } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

describe("changing settings", () => {
  it("changes only what was sent", async () => {
    const { ownerId, cookie } = await signUpOwner();
    const { id } = await makeBusiness({ ownerId, checklistDismissed: true });

    const res = await send(
      "PATCH",
      "/api/admin/settings",
      { setup: { hoursSeen: true } },
      cookie,
    );

    expect(res.status).toBe(200);
    expect(await getBusinessById(id)).toMatchObject({
      checklistDismissed: true,
      hoursSeen: true,
    });
  });
});
