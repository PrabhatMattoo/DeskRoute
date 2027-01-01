import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { OWNER, send, signUpOwner } from "./helpers/signed-in.ts";

const COMMAND = fileURLToPath(new URL("../reset-password.ts", import.meta.url));

const signIn = async (password: string) =>
  (await send("POST", "/api/auth/sign-in/email", { email: OWNER.email, password }))
    .status;

/** Whoever took the old password, or a signed-in device, must be out. */
it("gives the owner a new password, and signs every device out", async () => {
  const { cookie } = await signUpOwner();

  const printed = execFileSync(COMMAND, { encoding: "utf8" });
  const newPassword = /New password: (\S+)/.exec(printed)![1]!;

  expect(printed).toContain(OWNER.email);
  expect((await send("GET", "/api/admin/settings", undefined, cookie)).status).toBe(401);
  expect(await signIn(OWNER.password)).toBe(401);
  expect(await signIn(newPassword)).toBe(200);
});
