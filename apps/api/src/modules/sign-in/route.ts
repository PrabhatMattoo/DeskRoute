import { Hono } from "hono";
import { getOwner } from "../../repositories/owner.ts";

/** What the sign-in page has to know before anyone is signed in. */
export const signIn = new Hono().get("/", async (c) =>
  c.json({ registrationOpen: !(await getOwner()) }),
);
