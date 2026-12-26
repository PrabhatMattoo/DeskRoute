import { describe, it, expect } from "vitest";
import { routes } from "../routes.ts";
import { app } from "../app.ts";

const PUBLIC = ["/health", "/sign-in", "/auth/*"];

/** A made-up pass, since a wrong one has to fail like a missing one. */
const FORGED = "eyJhbGciOiJIUzI1NiJ9.e30.x";

/** Hono lists a route once for each of its handlers, and middleware as the method `ALL`. */
const checked = new Map(
  routes.routes
    .filter(({ method, path }) => method !== "ALL" && !PUBLIC.includes(path))
    .map(({ method, path }) => [`${method} ${path}`, [method, path] as const]),
);

describe("every route outside the public group", () => {
  it.each([...checked.values()])(
    "refuses someone without its key before reading the body: %s %s",
    async (method, path) => {
      const res = await app.request(`/api${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${FORGED}`,
        },
        ...(method === "GET" ? {} : { body: "{" }),
      });
      expect(res.status).toBe(401);
    },
  );
});
