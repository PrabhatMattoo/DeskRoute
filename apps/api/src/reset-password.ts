/** `pnpm reset-password`, run on the server by an owner who can no longer sign in. */
import { createInterface } from "node:readline/promises";
import { ApiError } from "@receptionist/core/api-error.js";
import { resetPassword } from "@receptionist/core/auth.js";
import { closeDb } from "@receptionist/core/db/client.js";
import { getOwner } from "@receptionist/core/repositories/owner.js";

async function askForNewPassword(): Promise<string> {
  const owner = await getOwner();
  if (!owner) return "Nobody has signed up yet. Open DeskRoute and create the account.";

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const newPassword = await prompt.question(`New password for ${owner.email}: `);
  prompt.close();

  try {
    await resetPassword(owner.email, newPassword);
  } catch (err) {
    if (err instanceof ApiError) return `Nothing changed. ${err.message}`;
    throw err;
  }
  return "The password is changed, and every device is signed out.";
}

try {
  console.log(await askForNewPassword());
} finally {
  await closeDb();
}
