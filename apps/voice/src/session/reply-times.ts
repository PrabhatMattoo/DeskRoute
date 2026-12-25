import { llm } from "@livekit/agents";

/** Nearest rank, since a call has too few replies to work out anything finer. */
const percentile = (sorted: number[], fraction: number) =>
  sorted[Math.ceil(fraction * sorted.length) - 1];

/** What the caller waited through, from their last word to the agent's first, as LiveKit measures it. */
export function replyTimesOf(history: llm.ChatContext) {
  const waits = history.items
    .flatMap((item) => (item instanceof llm.ChatMessage ? [item.metrics.e2eLatency] : []))
    .filter((seconds) => seconds !== undefined)
    .map((seconds) => Math.round(seconds * 1_000))
    .sort((a, b) => a - b);
  return {
    replies: waits.length,
    p50Ms: percentile(waits, 0.5),
    p95Ms: percentile(waits, 0.95),
  };
}
