import { describe, it, expect } from "vitest";
import { createApp } from "../app.js";

const app = createApp({ allowedOrigins: ["http://localhost:5173"] });

const postOnboarding = (body: string) =>
  app.request("/api/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

describe("POST /api/onboarding from someone signed out", () => {
  it("is refused before the body is validated", async () => {
    expect((await postOnboarding(JSON.stringify({ services: "none" }))).status).toBe(401);
  });

  it("is refused before a body over the limit is read", async () => {
    expect((await postOnboarding("x".repeat(600 * 1024))).status).toBe(413);
  });
});
