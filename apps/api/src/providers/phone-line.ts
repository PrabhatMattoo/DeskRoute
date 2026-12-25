/** What LiveKit needs to pass a number's calls to the agent. Each step creates only what is missing, so any of them can run twice. */
import {
  RoomAgentDispatch,
  RoomConfiguration,
  SIPMediaConfig,
  SIPMediaEncryption,
  type SIPDispatchRuleInfo,
} from "@livekit/protocol";
import { SipClient } from "livekit-server-sdk";
import { env } from "../env.ts";

/** The name the agent's worker registers under, in `apps/voice/src/worker.ts`. */
export const AGENT_NAME = "receptionist";

/** Where a provider sends the calls, over an encrypted connection. Null until the operator has set it. */
export const sipAddress = env.LIVEKIT_SIP_URI
  ? `${env.LIVEKIT_SIP_URI};transport=tls`
  : null;

const sip = new SipClient(env.LIVEKIT_URL, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);

/** Tells a trunk made here from one the operator made by hand. */
const trunkName = (number: string) => `DeskRoute ${number}`;

const sendsEveryCallToAgent = (rule: SIPDispatchRuleInfo) =>
  rule.trunkIds.length === 0 &&
  rule.inboundNumbers.length === 0 &&
  (rule.roomConfig?.agents ?? []).some(({ agentName }) => agentName === AGENT_NAME);

async function ensureDispatchRule(): Promise<void> {
  if ((await sip.listSipDispatchRule()).some(sendsEveryCallToAgent)) return;
  await sip.createSipDispatchRule(
    // Named after the number called, since a room's name ends up in LiveKit's logs.
    { type: "callee", roomPrefix: "call", randomize: true },
    {
      name: "DeskRoute",
      roomConfig: new RoomConfiguration({
        agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
      }),
    },
  );
}

const listTrunksOf = async (number: string) =>
  // The answer also holds trunks that accept every number, which name none.
  (await sip.listSipInboundTrunk({ numbers: [number] })).filter(({ numbers }) =>
    numbers.includes(number),
  );

export async function connectPhoneLine(number: string): Promise<void> {
  await ensureDispatchRule();
  if ((await listTrunksOf(number)).length > 0) return;
  await sip.createSipInboundTrunk(trunkName(number), [number], {
    media: new SIPMediaConfig({
      encryption: SIPMediaEncryption.SIP_MEDIA_ENCRYPT_ALLOW,
    }),
  });
}

export async function disconnectPhoneLine(number: string): Promise<void> {
  for (const { name, sipTrunkId } of await listTrunksOf(number)) {
    if (name === trunkName(number)) await sip.deleteSipTrunk(sipTrunkId);
  }
}
