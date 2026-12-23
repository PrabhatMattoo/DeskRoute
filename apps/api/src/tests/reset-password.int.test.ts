import { describe, it, expect } from "vitest";
import { resetPassword } from "@receptionist/core/auth.js";
import { makeGoogleAccount, makeOwner } from "@receptionist/core/tests/factories.js";
import { OWNER, send, signUpOwner } from "./helpers/signed-in.js";

const signIn = async (email: string, password: string) =>
  (await send("POST", "/api/auth/sign-in/email", { email, password })).status;

describe("resetPassword", () => {
  it("replaces the password and signs every device out", async () => {
    const { cookie } = await signUpOwner();

    await resetPassword(OWNER.email, "the-new-password");

    expect((await send("GET", "/api/onboarding/session", undefined, cookie)).status).toBe(
      401,
    );
    expect(await signIn(OWNER.email, OWNER.password)).toBe(401);
    expect(await signIn(OWNER.email, "the-new-password")).toBe(200);
  });

  it("gives a first password to an owner who only had Google", async () => {
    const owner = await makeOwner();
    await makeGoogleAccount(owner.id);

    await resetPassword(owner.email, "the-new-password");

    expect(await signIn(owner.email, "the-new-password")).toBe(200);
  });

  it("stays closed to the browser, which could ask for a token of its own", async () => {
    await signUpOwner();
    const res = await send("POST", "/api/auth/request-password-reset", {
      email: OWNER.email,
    });
    expect(res.status).toBe(400);
  });
});
