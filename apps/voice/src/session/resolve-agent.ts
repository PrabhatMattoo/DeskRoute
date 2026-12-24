import type { Service } from "@receptionist/shared";
import {
  getAgentById,
  getAgentByPhoneNumber,
  type AgentConfig,
} from "@receptionist/core/repositories/agents.ts";
import { listServices } from "@receptionist/core/repositories/services.ts";
import { listKnowledgeForPrompt } from "@receptionist/core/repositories/knowledge.ts";
import type { KnowledgeEntry } from "../receptionist/prompt.ts";

export type ResolvedAgent = {
  agent: AgentConfig;
  services: Service[];
  knowledge: KnowledgeEntry[];
};

export async function resolveAgent(
  by: { agentId: string } | { phoneNumber: string },
): Promise<ResolvedAgent | null> {
  const agent =
    "agentId" in by
      ? await getAgentById(by.agentId)
      : await getAgentByPhoneNumber(by.phoneNumber);
  if (!agent) return null;

  // The agent id is unknown until the first query resolves, so these two run
  // together rather than alongside it, costing no extra time to first audio.
  const [services, knowledge] = await Promise.all([
    listServices(agent.id),
    listKnowledgeForPrompt(agent.id),
  ]);

  return { agent, services, knowledge };
}
