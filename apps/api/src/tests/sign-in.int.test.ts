import { describe, it, expect } from "vitest";
import { makeBusiness } from "./helpers/factories.ts";
import { OWNER, send, signUp, signUpOwner } from "./helpers/signed-in.ts";

const STRANGER = { ...OWNER, email: "stranger@example.com" };

const registrationOpen = async () =>
  (await (await send("GET", "/api/sign-in")).json()).registrationOpen;

describe("signing up", () => {
  it("takes the setup link to become the owner, and refuses everyone after that", async () => {
    expect((await signUp(STRANGER, "")).status).toBe(403);
    expect(await registrationOpen()).toBe(true);
    expect((await signUp(OWNER)).status).toBe(200);

    expect(await registrationOpen()).toBe(false);
    expect((await signUp(STRANGER)).status).toBe(403);
  });
});

describe("someone signed in", () => {
  it("reaches the business they own, and no other", async () => {
    const { ownerId, cookie } = await signUpOwner();
    await makeBusiness({ name: "Somebody else's" });
    expect((await send("GET", "/api/admin/settings", undefined, cookie)).status).toBe(
      404,
    );

    await makeBusiness({ ownerId, name: "Dana's Salon" });
    const res = await send("GET", "/api/admin/settings", undefined, cookie);
    expect((await res.json()).business.name).toBe("Dana's Salon");
  });
});
