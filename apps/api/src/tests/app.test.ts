import { describe, it, expect, vi } from "vitest";
import { Hono } from "hono";
import { longText } from "@receptionist/shared";
import { z } from "zod";
import { answerError } from "../problem.ts";
import { body } from "../validate.ts";
import { app } from "./helpers/signed-in.ts";

const saving = new Hono()
  .post("/notes", body(z.object({ note: z.object({ text: longText }) })), (c) =>
    c.body(null, 204),
  )
  .get("/broken", () => {
    throw new Error("connect ECONNREFUSED 10.0.0.5:5432");
  })
  .onError(answerError);

const post = (text: string) =>
  saving.request("/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: text,
  });

describe("a failure", () => {
  it("names the field a value was refused in", async () => {
    const res = await post(JSON.stringify({ note: { text: "x".repeat(2001) } }));

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toBe("application/problem+json");
    const { detail, errors } = await res.json();
    expect(detail).toContain("2,000");
    expect(errors).toEqual([{ detail, pointer: "#/note/text" }]);
  });

  it("keeps the status of a body that is not JSON", async () => {
    expect((await post("{")).status).toBe(400);
  });

  it("never shows an unexpected error's own message", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await saving.request("/broken");

    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("ECONNREFUSED");
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });
});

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
