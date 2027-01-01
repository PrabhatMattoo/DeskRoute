import { Hono } from "hono";
import { AccessToken } from "livekit-server-sdk";
import { RoomConfiguration, RoomAgentDispatch } from "@livekit/protocol";
import { ApiError } from "../../api-error.ts";
import type { BusinessEnv } from "../../types.ts";
import { env } from "../../env.ts";
import { AGENT_NAME } from "../../providers/phone-line.ts";
import { jobsWithNobody } from "../../repositories/integrations.ts";

/** A room to talk to the agent in from the browser, and a token that says which business it answers for. */
export const testSession = new Hono<BusinessEnv>().post("/", async (c) => {
  const business = c.get("business");
  if (jobsWithNobody(business).length > 0) {
    throw new ApiError(
      400,
      "Your agent needs models to hear, think and speak. Choose the missing ones in Integrations.",
    );
  }
  const businessId = business.id;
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

  return c.json({
    serverUrl: env.LIVEKIT_BROWSER_URL ?? env.LIVEKIT_URL,
    token: await at.toJwt(),
    roomName,
  });
});
