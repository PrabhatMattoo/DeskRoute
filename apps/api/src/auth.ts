import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { account, session, user, verification } from "./db/auth-schema.ts";
import { db } from "./db/client.ts";
import { env } from "./env.ts";
import { getOwner } from "./repositories/owner.ts";
import { isSetupToken } from "./setup-link.ts";

const google =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
    : undefined;

export const googleConfigured = google !== undefined;

export const auth = betterAuth({
  appName: "DeskRoute",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.PUBLIC_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
    transaction: true,
  }),
  advanced: { database: { generateId: "uuid" } },
  // Google is only for the calendar. Open, this would let whoever holds that account in as the owner.
  disabledPaths: ["/sign-in/social"],
  emailAndPassword: { enabled: true },
  socialProviders: google && { google },
  account: {
    encryptOAuthTokens: true,
    // The calendar is often in a Google account with another email than the owner's.
    accountLinking: { allowDifferentEmails: true },
  },
  user: {
    // Covers every way of signing up, so registration closes here and nowhere else.
    validateUserInfo: async ({ source }, { headers }) => {
      if (source.action !== "create-user") return;
      if (await getOwner()) {
        return {
          error: "registration_closed",
          errorDescription: "This DeskRoute already has an owner. Sign in instead.",
        };
      }
      if (await isSetupToken(headers?.get("X-Setup-Token"))) return;
      return {
        error: "setup_link_needed",
        errorDescription: "Open the setup link to create the first account.",
      };
    },
  },
  onAPIError: { errorURL: "/integrations/google-calendar" },
});
