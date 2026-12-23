import { Hono } from "hono";
import { googleConfigured } from "@receptionist/core/auth.js";
import { getOwner } from "@receptionist/core/repositories/owner.js";

/** What the sign-in page has to know before anyone is signed in. */
export const signIn = new Hono().get("/", async (c) =>
  c.json({ registrationOpen: !(await getOwner()), googleConfigured }),
);
