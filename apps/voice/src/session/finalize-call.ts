import {
  finishCall,
  saveCallSummary,
  type FinishCallData,
} from "@receptionist/core/repositories/calls.js";
import { generateCallSummary } from "./summary.js";

/** The transcript is saved first, so a summary that hangs or fails costs only the summary. */
export async function finalizeCall(
  agentId: string,
  callId: string,
  ended: FinishCallData,
  summarize: typeof generateCallSummary = generateCallSummary,
): Promise<void> {
  await finishCall(agentId, callId, ended);

  try {
    const summary = await summarize(ended.transcript);
    if (summary) await saveCallSummary(agentId, callId, summary);
  } catch (err) {
    console.error("[worker] could not save the summary:", callId, err);
  }
}
