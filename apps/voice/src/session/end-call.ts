import { voice, type llm } from "@livekit/agents";
import { parseResponse } from "hono/client";
import type { CallApi, CallEnding, TranscriptEntry } from "../api.ts";
import type { Call } from "../receptionist/call.ts";
import { generateCallSummary } from "./summary.ts";
import { extractTranscript } from "./transcript.ts";

function outcomeOf(
  call: Pick<Call, "wasBooked" | "wasEscalated">,
  transcript: TranscriptEntry[],
  reason: voice.CloseEvent["reason"] | null,
): CallEnding["outcome"] {
  if (reason === voice.CloseReason.ERROR) return "error";
  // One line is the greeting, so the caller left without a word.
  const leftAtOnce =
    reason === voice.CloseReason.PARTICIPANT_DISCONNECTED && transcript.length <= 1;
  if (leftAtOnce) return "abandoned";
  if (call.wasBooked) return "booked";
  return call.wasEscalated ? "escalated" : "answered";
}

/** The transcript is saved first, so a summary that hangs or fails costs only the summary. */
export async function endCall(
  call: Pick<Call, "wasBooked" | "wasEscalated"> & { api: CallApi },
  history: llm.ChatContext,
  reason: voice.CloseEvent["reason"] | null,
  summarize: typeof generateCallSummary = generateCallSummary,
): Promise<void> {
  const transcript = extractTranscript(history);
  const outcome = outcomeOf(call, transcript, reason);
  await parseResponse(call.api.end.$post({ json: { outcome, transcript } }));

  try {
    const summary = await summarize(transcript);
    if (summary) await parseResponse(call.api.summary.$put({ json: { summary } }));
  } catch (err) {
    console.error("[worker] could not save the summary:", err);
  }
}
