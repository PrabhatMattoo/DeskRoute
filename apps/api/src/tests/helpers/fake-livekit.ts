import { onTestFinished, vi } from "vitest";

type Trunk = { sipTrunkId: string; name: string; numbers: string[] };

/** What the SDK sends, whichever method it calls. */
type Sent = { trunk: Omit<Trunk, "sipTrunkId">; numbers: string[]; sipTrunkId: string };

/** LiveKit's phone service, as `phone-line.ts` uses it. `phone-line.live.test.ts` holds it to what the real one answers. */
export function fakeLiveKit() {
  const livekit = { trunks: [] as Trunk[], rules: [] as object[], isDown: false };

  const answer: Record<string, (sent: Sent) => object> = {
    ListSIPDispatchRule: () => ({ items: livekit.rules }),
    CreateSIPDispatchRule: (rule) => {
      livekit.rules.push(rule);
      return rule;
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
