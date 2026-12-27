import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { isAPIError } from "better-auth/api";
import { ApiError } from "./api-error.ts";
import { account, session, user, verification } from "./db/auth-schema.ts";
import { db } from "./db/client.ts";
import { env } from "./env.ts";
import { getOwner } from "./repositories/owner.ts";

const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
    : undefined;

export const googleConfigured = google !== undefined;

export const auth = betterAuth({
  appName: "DeskRoute",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
    transaction: true,
  }),
  advanced: { database: { generateId: "uuid" } },
  // Google is only for the calendar. Open, this would let whoever holds that account in as the owner.
  disabledPaths: ["/sign-in/social"],
  emailAndPassword: { enabled: true, revokeSessionsOnPasswordReset: true },
  socialProviders: google && { google },
  account: {
    encryptOAuthTokens: true,
    // The calendar is often in a Google account with another email than the owner's.
    accountLinking: { allowDifferentEmails: true },
  },
  user: {
    // Covers every way of signing up, so registration closes here and nowhere else.
    validateUserInfo: async ({ source }) => {
      if (source.action !== "create-user" || !(await getOwner())) return;
      return {
        error: "registration_closed",
        errorDescription: "This DeskRoute already has an owner. Sign in instead.",
      };
    },
  },
  onAPIError: { errorURL: "/integrations/google-calendar" },
});

/** Better Auth's own reset, with its one-time token used here rather than emailed. */
export async function resetPassword(email: string, newPassword: string): Promise<void> {
  let token = "";
  const { api } = betterAuth({
    ...auth.options,
    emailAndPassword: {
      ...auth.options.emailAndPassword,
      sendResetPassword: async (reset) => {
        token = reset.token;
      },
    },
  });
  await api.requestPasswordReset({ body: { email } });
  try {
    await api.resetPassword({ body: { newPassword, token } });
  } catch (err) {
    // Its message is a sentence without the period, such as "Password too short".
    if (isAPIError(err)) throw new ApiError(400, `${err.message}.`);
    throw err;
  }
}
