import { app } from "../../app.ts";
import { setupLink } from "../../setup-link.ts";

export const OWNER = {
  name: "Dana Whitfield",
  email: "dana@example.com",
  password: "a-long-enough-password",
};

type Json = Record<string, unknown>;

/** A request as the dashboard sends it, from its own origin. */
export const send = (
  method: string,
  path: string,
  json?: Json,
  cookie = "",
  headers: Record<string, string> = {},
) =>
  app.request(path, {
    method,
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
      Cookie: cookie,
      ...headers,
    },
    body: json && JSON.stringify(json),
  });

const SETUP_TOKEN = new URL(setupLink).hash.replace("#setup=", "");

export const signUp = (person: typeof OWNER, setupToken = SETUP_TOKEN) =>
  send("POST", "/api/auth/sign-up/email", person, "", { "X-Setup-Token": setupToken });

/** Makes the install's owner, and answers with who they are and their session cookie. */
export async function signUpOwner() {
  const res = await signUp(OWNER);
  const { user } = (await res.json()) as { user: { id: string } };
  const cookie = res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  return { ownerId: user.id, cookie };
}
