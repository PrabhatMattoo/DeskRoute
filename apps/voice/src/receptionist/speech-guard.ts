import type { llm } from "@livekit/agents";

/**
 * A turn either calls a tool or it talks, so no caller hears tool-call JSON and
 * the model's deliberation. A rule about the turn's shape, not its words.
 */

/** True when this chunk carries words the caller would hear. */
function carriesSpeech(chunk: llm.ChatChunk | string): boolean {
  if (typeof chunk === "string") return chunk.length > 0;
  return Boolean(chunk.delta?.content);
}

function carriesToolCall(chunk: llm.ChatChunk | string): boolean {
  if (typeof chunk === "string") return false;
  return (chunk.delta?.toolCalls?.length ?? 0) > 0;
}

/** Keeps the tool call, usage and provider metadata the session still needs. */
function withoutSpeech(chunk: llm.ChatChunk): llm.ChatChunk {
  if (!chunk.delta) return chunk;
  const { content: _dropped, ...delta } = chunk.delta;
  return { ...chunk, delta };
}

/** The stream stays generic: `ReadableStream` is invariant, so restating the
 *  element type would not unify with the SDK's signature. */
type Inspectable = llm.ChatChunk | string | symbol;

/** Buffers a turn to end of stream, because the tool call can arrive after the text. */
export function suppressSpeechOnToolTurns(
  source: ReadableStream<unknown>,
): ReadableStream<unknown> {
  return new ReadableStream<unknown>({
    async start(controller) {
      const reader = source.getReader();
      const buffered: Inspectable[] = [];
      let sawToolCall = false;

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          // The SDK's signature leaves the type open, and it sends nothing else.
          const chunk = value as Inspectable;
          if (typeof chunk !== "symbol" && carriesToolCall(chunk)) sawToolCall = true;
          buffered.push(chunk);
        }

        for (const chunk of buffered) {
          if (!sawToolCall || typeof chunk === "symbol") {
            controller.enqueue(chunk);
            continue;
          }
          // A tool turn: drop plain-string speech outright, and strip the text
          // off structured chunks while keeping the tool call they carry.
          if (typeof chunk === "string") continue;
          if (!carriesSpeech(chunk)) {
            controller.enqueue(chunk);
            continue;
          }
          const stripped = withoutSpeech(chunk);
          if (carriesToolCall(stripped) || stripped.usage) {
            controller.enqueue(stripped);
          }
        }

        controller.close();
      } catch (err) {
        controller.error(err);
      } finally {
        reader.releaseLock();
      }
    },
    cancel(reason) {
      return source.cancel(reason);
    },
  });
}
