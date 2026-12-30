import { onTestFinished, vi } from "vitest";

type Trunk = {
  sipTrunkId: string;
  name: string;
  numbers: string[];
  allowedAddresses?: string[];
};

type Rule = { sipDispatchRuleId: string; trunkIds?: string[] };

/** What the SDK sends, whichever method it calls. */
type Sent = {
  trunk: Omit<Trunk, "sipTrunkId">;
  numbers: string[];
  sipTrunkId: string;
  sipDispatchRuleId: string;
  update: { allowedAddresses: { set: string[] }; trunkIds: { add?: string[] } };
};

/** LiveKit's phone service, as `phone-line.ts` uses it. `phone-line.live.test.ts` holds it to what the real one answers. */
export function fakeLiveKit() {
  const livekit: { trunks: Trunk[]; rules: Rule[]; isDown: boolean } = {
    trunks: [],
    rules: [],
    isDown: false,
  };

  const answer: Record<string, (sent: Sent) => object> = {
    ListSIPDispatchRule: () => ({ items: livekit.rules }),
    CreateSIPDispatchRule: (sent) => {
      const made = { ...sent, sipDispatchRuleId: crypto.randomUUID() };
      livekit.rules.push(made);
      return made;
    },
    UpdateSIPDispatchRule: ({ sipDispatchRuleId, update }) => {
      const rule = livekit.rules.find(
        (each) => each.sipDispatchRuleId === sipDispatchRuleId,
      )!;
      rule.trunkIds = [
        ...new Set([...(rule.trunkIds ?? []), ...(update.trunkIds.add ?? [])]),
      ];
      return rule;
    },
    DeleteSIPDispatchRule: ({ sipDispatchRuleId }) => {
      livekit.rules = livekit.rules.filter(
        (rule) => rule.sipDispatchRuleId !== sipDispatchRuleId,
      );
      return {};
    },
    ListSIPInboundTrunk: ({ numbers }) => ({
      items: livekit.trunks.filter((trunk) =>
        trunk.numbers.some((number) => numbers.includes(number)),
      ),
    }),
    CreateSIPInboundTrunk: ({ trunk }) => {
      const made = { ...trunk, sipTrunkId: crypto.randomUUID() };
      livekit.trunks.push(made);
      return made;
    },
    UpdateSIPInboundTrunk: ({ sipTrunkId, update }) => {
      const trunk = livekit.trunks.find((each) => each.sipTrunkId === sipTrunkId)!;
      trunk.allowedAddresses = update.allowedAddresses.set;
      return trunk;
    },
    DeleteSIPTrunk: ({ sipTrunkId }) => {
      livekit.trunks = livekit.trunks.filter((trunk) => trunk.sipTrunkId !== sipTrunkId);
      return {};
    },
  };

  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    if (livekit.isDown) return Response.json({ msg: "down" }, { status: 503 });
    const method = new URL(url).pathname.replace("/twirp/livekit.SIP/", "");
    return Response.json(answer[method]!(await new Request(url, init).json()));
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  return livekit;
}
