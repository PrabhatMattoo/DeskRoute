import { Hono } from "hono";
import { AccessToken } from "livekit-server-sdk";
import { RoomConfiguration, RoomAgentDispatch } from "@livekit/protocol";
import type { BusinessEnv } from "../../types.ts";
import { env } from "../../env.ts";
import { AGENT_NAME } from "../../providers/phone-line.ts";

/** A room to talk to the agent in from the browser, and a token that says which business it answers for. */
export const testSession = new Hono<BusinessEnv>().post("/", async (c) => {
  const businessId = c.get("business").id;
  const roomName = `test-${businessId}-${Date.now()}`;

  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: `admin-${businessId}`,
    name: "Admin (Test)",
    attributes: { testBusinessId: businessId },
    ttl: "10m",
  });

  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });

  return c.json({ serverUrl: env.LIVEKIT_URL, token: await at.toJwt(), roomName });
});
