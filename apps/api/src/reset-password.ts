#!/usr/bin/env node
/** `reset-password`, run in the API's container by an owner who can't sign in. The dashboard has the way to change a known one. */
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { auth } from "./auth.ts";
import { closeDb } from "./db/client.ts";
import { getOwner } from "./repositories/owner.ts";

async function resetPassword(email: string): Promise<string> {
  let token = "";
  // Only here, since with a way to send the token the API would take requests for one from anybody.
  const { api } = betterAuth({
    ...auth.options,
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async (reset) => {
        token = reset.token;
      },
    },
  });
  const newPassword = randomBytes(12).toString("base64url");
  await api.requestPasswordReset({ body: { email } });
  await api.resetPassword({ body: { newPassword, token } });
  return newPassword;
}

try {
  const owner = await getOwner();
  console.log(
    owner
      ? `✓ Reset the password

Email: ${owner.email}
New password: ${await resetPassword(owner.email)}

Every device is signed out. To choose your own password, sign in and open Settings, Account.`
      : "No account exists yet. Open the setup link to create one.",
  );
} finally {
  await closeDb();
}
