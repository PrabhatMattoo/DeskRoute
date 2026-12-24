import { llm } from "@livekit/agents";
import type { TranscriptEntry } from "../api.ts";
import { env } from "../env.ts";
import { buildLLM } from "./pipeline.ts";

const SUMMARY_PROMPT = `Summarize this phone call in 3-4 sentences. Focus on:
- What the caller wanted
- What was resolved or answered
- Any follow-ups needed (escalations, callbacks, pending bookings)
Keep it factual and concise. Do not use bullet points.`;

const MIN_SUMMARY_ENTRIES = 3;

/** A small model, since larger ones embellish and invent follow-ups. Empty when too little was said. */
export async function generateCallSummary(
  transcript: TranscriptEntry[],
): Promise<string> {
  if (transcript.length < MIN_SUMMARY_ENTRIES) return "";

  const formatted = transcript
    .map((entry) => `${entry.role === "user" ? "Caller" : "Agent"}: ${entry.text}`)
    .join("\n");

  const model = buildLLM(env.SUMMARY_LLM_MODEL);

  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({ role: "system", content: SUMMARY_PROMPT });
  chatCtx.addMessage({ role: "user", content: formatted });

  try {
    let text = "";
    for await (const chunk of model.chat({ chatCtx })) {
      text += chunk.delta?.content ?? "";
    }
    // Some providers answer with nothing and no error, as OpenRouter does without credits.
    if (!text.trim()) throw new Error(`${env.SUMMARY_LLM_MODEL} returned no summary`);
    return text.trim();
  } finally {
    await model.aclose().catch(() => {});
  }
}
