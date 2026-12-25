import { describe, expect, it } from "vitest";
import { whoIsCalling } from "../session/who-is-calling.ts";

const dialled = { "sip.trunkPhoneNumber": "14155550100" };

describe("whoIsCalling", () => {
  it("reads the number dialled and the caller's own", () => {
    expect(whoIsCalling({ ...dialled, "sip.phoneNumber": "+14155550123" })).toEqual({
      dialledNumber: "+14155550100",
      callerPhone: "+14155550123",
    });
  });

  /** A placeholder would be one identity shared by every withheld caller. */
  it.each<Record<string, string>>([
    {},
    { "sip.phoneNumber": " " },
    { "sip.phoneNumber": "anonymous" },
    { "sip.phoneNumber": "+266696687" },
  ])("has no number for one withheld: %o", (sip) => {
    expect(whoIsCalling({ ...dialled, ...sip })).toMatchObject({ callerPhone: null });
  });

  it("answers nothing when no number was dialled", () => {
    expect(whoIsCalling({ "sip.phoneNumber": "+14155550123" })).toBeNull();
  });
});
