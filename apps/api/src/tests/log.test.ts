import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { putCalendarEvent } from "../providers/calendar.ts";
import { describeError } from "../log.ts";
import { fakeGoogle } from "./helpers/fake-google.ts";

/** Both libraries put what was sent onto the error they throw. */
describe("a logged error", () => {
  it("leaves out the caller's details when Google fails", async () => {
    fakeGoogle().down.add("write");
    const err: unknown = await putCalendarEvent(
      { token: "renewed", id: "calendar" },
      crypto.randomUUID(),
      {
        summary: "Colour — Dana",
        description: "",
        start: new Date(),
        end: new Date(),
        timeZone: "UTC",
      },
    ).catch((thrown: unknown) => thrown);

    expect(describeError(err)).toMatchObject({ status: 503 });
    expect(JSON.stringify(describeError(err))).not.toContain("Dana");
  });

  it("leaves out the values of a query, and keeps the query and its cause", () => {
    const err = new DrizzleQueryError(
      "insert into callers values ($1)",
      ["+14155550123"],
      new Error("connection lost"),
    );
    expect(describeError(err)).toMatchObject({
      message: "connection lost",
      query: "insert into callers values ($1)",
    });
    expect(JSON.stringify(describeError(err))).not.toContain("+14155550123");
  });
});
