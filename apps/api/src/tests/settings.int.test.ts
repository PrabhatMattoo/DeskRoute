import { describe, expect, it } from "vitest";
import { getAgentById } from "@receptionist/core/repositories/agents.ts";
import { makeAgent } from "@receptionist/core/tests/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

describe("changing settings", () => {
  it("changes only what was sent", async () => {
    const { ownerId, cookie } = await signUpOwner();
    const { id } = await makeAgent({ ownerId, checklistDismissed: true });

    const res = await send(
      "PATCH",
      "/api/admin/settings",
      { setup: { hoursSeen: true } },
      cookie,
    );

    expect(res.status).toBe(200);
    expect(await getAgentById(id)).toMatchObject({
      checklistDismissed: true,
      hoursSeen: true,
    });
  });
});
