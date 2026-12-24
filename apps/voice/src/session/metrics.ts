import type { metrics as agentMetrics } from "@livekit/agents";

/** A single latency figure, aggregated. */
type Percentiles = { count: number; p50: number; p95: number };

type LatencyReport = {
  eouDelayMs: Percentiles;
  llmTtftMs: Percentiles;
  ttsTtfbMs: Percentiles;
  /** Best-case perceived pause: EOU + first token + first byte, at p50/p95. */
  responseMs: Percentiles;
};

/** Nearest-rank: interpolating over nine samples implies precision that is not there. */
function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil(fraction * sorted.length);
  return sorted[Math.min(rank, sorted.length) - 1]!;
}

function summarise(values: number[]): Percentiles {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
  };
}

/** Per call, because one worker handles concurrent calls for different agents. */
export class CallMetrics {
  private readonly eou: number[] = [];
  private readonly transcription: number[] = [];
  private readonly llmTtft: number[] = [];
  private readonly ttsTtfb: number[] = [];

  /** Cancelled requests are skipped: a barge-in truncates a latency nobody heard. */
  record(metric: agentMetrics.AgentMetrics): void {
    switch (metric.type) {
      case "eou_metrics":
        if (metric.endOfUtteranceDelayMs > 0) this.eou.push(metric.endOfUtteranceDelayMs);
        if (metric.transcriptionDelayMs > 0) {
          this.transcription.push(metric.transcriptionDelayMs);
        }
        break;
      case "llm_metrics":
        if (!metric.cancelled && metric.ttftMs > 0) this.llmTtft.push(metric.ttftMs);
        break;
      case "tts_metrics":
        if (metric.ttfbMs > 0) this.ttsTtfb.push(metric.ttfbMs);
        break;
      default:
        break;
    }
  }

  get turnCount(): number {
    return Math.max(this.eou.length, this.llmTtft.length, this.ttsTtfb.length);
  }

  report(): LatencyReport {
    // Summed per index rather than p50+p50+p50: adding percentiles from
    // independent distributions overstates the typical case.
    const turns = Math.min(this.eou.length, this.llmTtft.length, this.ttsTtfb.length);
    const response = Array.from(
      { length: turns },
      (_, i) => this.eou[i]! + this.llmTtft[i]! + this.ttsTtfb[i]!,
    );

    return {
      eouDelayMs: summarise(this.eou),
      llmTtftMs: summarise(this.llmTtft),
      ttsTtfbMs: summarise(this.ttsTtfb),
      responseMs: summarise(response),
    };
  }
}
