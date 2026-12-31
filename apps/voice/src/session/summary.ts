import { llm } from "@livekit/agents";
import type { OpenedCall, TranscriptEntry } from "../api.ts";
import { buildLLM } from "./pipeline.ts";

const SUMMARY_PROMPT = `Summarize this phone call for the business owner in at most four sentences.
Say what the caller wanted, what the agent answered or booked, and what the team still has to do.
Write only what was said in the call, in plain sentences without lists.`;

const MIN_SUMMARY_ENTRIES = 3;

/** Empty when too little was said. */
export async function generateCallSummary(
  transcript: TranscriptEntry[],
  languageModel: OpenedCall["models"]["languageModel"],
): Promise<string> {
  if (transcript.length < MIN_SUMMARY_ENTRIES) return "";

  const formatted = transcript
    .map((entry) => `${entry.role === "user" ? "Caller" : "Agent"}: ${entry.text}`)
    .join("\n");

  const model = buildLLM(languageModel);

  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({ role: "system", content: SUMMARY_PROMPT });
  chatCtx.addMessage({ role: "user", content: formatted });

  try {
    let text = "";
    for await (const chunk of model.chat({ chatCtx })) {
      text += chunk.delta?.content ?? "";
    }
    // Some providers answer with nothing and no error, as OpenRouter does without credits.
    if (!text.trim()) throw new Error(`${languageModel.model} returned no summary`);
    return text.trim();
  } finally {
    await model.aclose().catch(() => {});
  }
}
