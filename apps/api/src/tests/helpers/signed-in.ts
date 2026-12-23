import { createApp } from "../../app.js";

export const app = createApp();

export const OWNER = {
  name: "Dana Whitfield",
  email: "dana@example.com",
  password: "a-long-enough-password",
};

type Json = Record<string, unknown>;

/** A request as the dashboard sends it, from its own origin. */
export const send = (method: string, path: string, json?: Json, cookie = "") =>
  app.request(path, {
    method,
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: json && JSON.stringify(json),
  });

export const signUp = (person: typeof OWNER) =>
  send("POST", "/api/auth/sign-up/email", person);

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
