import { describe, it, expect } from "vitest";
import { app } from "../app.ts";

describe("the app", () => {
  it("refuses a body over the limit before anything reads it", async () => {
    const res = await app.request("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(600 * 1024),
    });
    expect(res.status).toBe(413);
  });

  it("answers an unknown address under /api with a refusal, not the dashboard", async () => {
    expect((await app.request("/api/nothing-here")).status).toBe(404);
  });
});
