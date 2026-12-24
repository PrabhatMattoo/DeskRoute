import { describe, it, expect } from "vitest";
import { routes } from "../routes.ts";
import { app } from "./helpers/signed-in.ts";

const PUBLIC = ["/health", "/sign-in", "/auth/*"];

/** Hono lists middleware beside handlers, and gives it the method `ALL`. */
const checked = routes.routes.filter(
  ({ method, path }) => method !== "ALL" && !PUBLIC.includes(path),
);

describe("every route outside the public group", () => {
  it.each(checked.map(({ method, path }) => [method, path]))(
    "refuses someone signed out before reading the body: %s %s",
    async (method, path) => {
      const res = await app.request(`/api${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(method === "GET" ? {} : { body: "{" }),
      });
      expect(res.status).toBe(401);
    },
  );
});
