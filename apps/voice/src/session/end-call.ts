import { voice, type llm } from "@livekit/agents";
import { parseResponse } from "hono/client";
import type { CallEnding, TranscriptEntry } from "../api.ts";
import type { Call } from "../receptionist/call.ts";
import { generateCallSummary } from "./summary.ts";
import { extractTranscript } from "./transcript.ts";

function outcomeOf(
  call: Pick<Call, "wasBooked" | "leftQuestion">,
  transcript: TranscriptEntry[],
  reason: voice.CloseEvent["reason"] | null,
): CallEnding["outcome"] {
  if (reason === voice.CloseReason.ERROR) return "error";
  if (!transcript.some(({ role }) => role === "user")) return "abandoned";
  if (call.wasBooked) return "booked";
  return call.leftQuestion ? "question" : "answered";
}

/** The transcript is saved first, so a summary that hangs or fails costs only the summary. */
export async function endCall(
  call: Pick<Call, "wasBooked" | "leftQuestion" | "models" | "apiAfterCall" | "log">,
  history: llm.ChatContext,
  reason: voice.CloseEvent["reason"] | null,
  summarize: typeof generateCallSummary = generateCallSummary,
): Promise<void> {
  const transcript = extractTranscript(history);
  const outcome = outcomeOf(call, transcript, reason);
  const { apiAfterCall: api } = call;
  try {
    await parseResponse(api.end.$post({ json: { outcome, transcript } }));
  } catch (err) {
    call.log.error({ err, outcome }, "Could not save the call");
    return;
  }

  try {
    const summary = await summarize(transcript, call.models.languageModel);
    if (summary) await parseResponse(api.summary.$put({ json: { summary } }));
  } catch (err) {
    call.log.error({ err }, "Could not save the summary");
  }
}
