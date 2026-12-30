/** What only the real LiveKit confirms: it takes our trunk and rule, finds them again, and lets the trunk go. */
import { SipClient } from "livekit-server-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../env.ts";
import { isOnLiveKitCloud } from "../providers/livekit.ts";
import { connectPhoneLine, disconnectPhoneLine } from "../providers/phone-line.ts";

/** Kept for fiction, so no caller can be waiting on it. */
const NUMBER = "+15035550142";

/** Kept for documentation. On LiveKit Cloud nobody is asked for any. */
const allowedAddresses = isOnLiveKitCloud ? null : ["192.0.2.0/24"];

const sip = new SipClient(env.LIVEKIT_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);

const ruleIds = async () =>
  (await sip.listSipDispatchRule()).map(({ sipDispatchRuleId }) => sipDispatchRuleId);
const trunks = () => sip.listSipInboundTrunk({ numbers: [NUMBER] });

describe("a phone line, for real", () => {
  let before: string[];
  beforeAll(async () => {
    before = await ruleIds();
  });
  afterAll(async () => {
    await disconnectPhoneLine(NUMBER);
    for (const id of await ruleIds()) {
      if (!before.includes(id)) await sip.deleteSipDispatchRule(id);
    }
  });

  it("is made once, and goes when the number is removed", async () => {
    await connectPhoneLine({ number: NUMBER, allowedAddresses });
    const rules = await ruleIds();
    await connectPhoneLine({ number: NUMBER, allowedAddresses });

    expect(await trunks()).toMatchObject([{ numbers: [NUMBER] }]);
    expect(await ruleIds()).toEqual(rules);

    await disconnectPhoneLine(NUMBER);
    expect(await trunks()).toEqual([]);
  });
});
