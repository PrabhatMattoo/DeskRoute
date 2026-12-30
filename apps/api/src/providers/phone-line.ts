/** What LiveKit needs to pass a number's calls to the agent. Each step creates only what is missing, so any of them can run twice. */
import {
  ListUpdate,
  RoomAgentDispatch,
  RoomConfiguration,
  SIPMediaConfig,
  SIPMediaEncryption,
  type SIPDispatchRuleInfo,
} from "@livekit/protocol";
import { SipClient } from "livekit-server-sdk";
import { env } from "../env.ts";
import { isOnLiveKitCloud } from "./livekit.ts";

/** The name the agent's worker registers under, in `apps/voice/src/worker.ts`. */
export const AGENT_NAME = "receptionist";

/** Null where no phone provider can reach LiveKit: on a developer's machine, or on LiveKit Cloud until the operator names it. */
function findSipAddress(): string | null {
  const { hostname } = new URL(env.PUBLIC_URL);
  const own = isOnLiveKitCloud || hostname === "localhost" ? null : `sip:${hostname}`;
  const uri = env.LIVEKIT_SIP_URI ?? own;
  return uri && `${uri};transport=${isOnLiveKitCloud ? "tls" : "tcp"}`;
}

/** Where a provider sends the calls. */
export const sipAddress = findSipAddress();

const sip = new SipClient(env.LIVEKIT_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);

export type PhoneLine = {
  number: string;
  /** Where the provider's calls come from. Null on LiveKit Cloud, which isn't asked to check. */
  allowedAddresses: string[] | null;
};

/** Tells a trunk made here from one the operator made by hand. */
const trunkName = (number: string) => `DeskRoute ${number}`;

const listTrunksOf = async (number: string) =>
  // The answer also holds trunks that accept every number, which name none.
  (await sip.listSipInboundTrunk({ numbers: [number] })).filter(({ numbers }) =>
    numbers.includes(number),
  );

async function ensureTrunk({ number, allowedAddresses }: PhoneLine): Promise<string> {
  const [trunk] = await listTrunksOf(number);
  if (!trunk) {
    const made = await sip.createSipInboundTrunk(trunkName(number), [number], {
      allowedAddresses: allowedAddresses ?? [],
      media: new SIPMediaConfig({
        encryption: SIPMediaEncryption.SIP_MEDIA_ENCRYPT_ALLOW,
      }),
    });
    return made.sipTrunkId;
  }
  if (allowedAddresses) {
    await sip.updateSipInboundTrunkFields(trunk.sipTrunkId, {
      allowedAddresses: new ListUpdate({ set: allowedAddresses }),
    });
  }
  return trunk.sipTrunkId;
}

const sendsCallsToAgent = (rule: SIPDispatchRuleInfo) =>
  rule.inboundNumbers.length === 0 &&
  (rule.roomConfig?.agents ?? []).some(({ agentName }) => agentName === AGENT_NAME);

/** A rule that names no trunk takes every call, also one that no trunk let in. LiveKit Cloud needs that for the numbers it rents out. */
async function findDispatchRule() {
  const rules = (await sip.listSipDispatchRule()).filter(sendsCallsToAgent);
  return isOnLiveKitCloud
    ? rules.find(({ trunkIds }) => trunkIds.length === 0)
    : rules[0];
}

async function ensureDispatchRule(trunkId: string): Promise<void> {
  const rule = await findDispatchRule();
  if (!rule) {
    await sip.createSipDispatchRule(
      // Named after the number called, since a room's name ends up in LiveKit's logs.
      { type: "callee", roomPrefix: "call", randomize: true },
      {
        name: "DeskRoute",
        trunkIds: isOnLiveKitCloud ? [] : [trunkId],
        roomConfig: new RoomConfiguration({
          agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
        }),
      },
    );
  } else if (!isOnLiveKitCloud) {
    await sip.updateSipDispatchRuleFields(rule.sipDispatchRuleId, {
      trunkIds: new ListUpdate({ add: [trunkId] }),
    });
  }
}

/** The rule goes with its last trunk, since without one it would take every call. */
async function releaseDispatchRule(trunkId: string): Promise<void> {
  const rule = isOnLiveKitCloud ? null : await findDispatchRule();
  if (!rule) return;
  if (rule.trunkIds.every((id) => id === trunkId)) {
    await sip.deleteSipDispatchRule(rule.sipDispatchRuleId);
    return;
  }
  await sip.updateSipDispatchRuleFields(rule.sipDispatchRuleId, {
    trunkIds: new ListUpdate({ remove: [trunkId] }),
  });
}

export async function connectPhoneLine(line: PhoneLine): Promise<void> {
  await ensureDispatchRule(await ensureTrunk(line));
}

export async function disconnectPhoneLine(number: string): Promise<void> {
  for (const { name, sipTrunkId } of await listTrunksOf(number)) {
    await releaseDispatchRule(sipTrunkId);
    if (name === trunkName(number)) await sip.deleteSipTrunk(sipTrunkId);
  }
}
