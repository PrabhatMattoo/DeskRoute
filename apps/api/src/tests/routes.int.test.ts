import { expect, it } from "vitest";
import { routes } from "../routes.ts";
import { makeOpenBusiness, openCall } from "./helpers/calls.ts";
import { makeBusiness } from "./helpers/factories.ts";
import { send, signUpOwner } from "./helpers/signed-in.ts";

/** Hono lists a route once for each of its handlers. */
const withId = new Map(
  routes.routes
    .filter(({ method, path }) => method !== "ALL" && path.includes("/:id"))
    .map(({ method, path }) => [`${method} ${path}`, [method, path] as const]),
);

/** Postgres refuses such an id with an error of its own, which would read as our fault. */
it.each([...withId.values()])(
  "has nothing at an id that is not one: %s %s",
  async (method, path) => {
    const at = path.replace(":id", "not-an-id");
    if (path.startsWith("/agent/call")) {
      const call = await openCall((await makeOpenBusiness()).number);
      expect((await call.send(method, at.replace("/agent/call", ""), {})).status).toBe(
        404,
      );
      return;
    }
    const { ownerId, cookie } = await signUpOwner();
    await makeBusiness({ ownerId });
    const json = method === "GET" ? undefined : {};
    expect((await send(method, `/api${at}`, json, cookie)).status).toBe(404);
  },
);
