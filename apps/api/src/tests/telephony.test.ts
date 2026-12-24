import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchPhoneNumbers } from "../providers/telephony.ts";

/** A partial area code is a caller mistake LiveKit reports as an opaque carrier
 *  failure, so the length is checked before the request. */
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ items: [] }),
    text: async () => "{}",
  });
});

const sentBody = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);

describe("searchPhoneNumbers", () => {
  it("refuses anything but three digits before it reaches the carrier", async () => {
    for (const bad of ["50", "abc", "5035"]) {
      await expect(searchPhoneNumbers(bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats an empty string as no code rather than an invalid one", async () => {
    // The field starts empty and the button stays enabled, so this is the
    // ordinary first load, not a mistake.
    await searchPhoneNumbers("");
    expect(sentBody()).not.toHaveProperty("area_code");
  });
});
