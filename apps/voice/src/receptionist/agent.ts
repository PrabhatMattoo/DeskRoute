import type { llm } from "@livekit/agents";
import { voice } from "@livekit/agents";
import type { Call } from "./call.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { createAgentTools } from "./tools.ts";
import { suppressSpeechOnToolTurns } from "./speech-guard.ts";

/**
 * Its own module with no side effects: `worker.ts` calls `cli.runApp()` at the
 * top level, and `withMockTools` keys on the constructor.
 */
export class ReceptionistAgent extends voice.Agent {
  private readonly unfinished = new Set<voice.SpeechHandle>();

  constructor(call: Call) {
    super({
      instructions: buildSystemPrompt(call),
      tools: createAgentTools(call),
    });
  }

  override async onEnter(): Promise<void> {
    this.session.on(voice.AgentSessionEventTypes.SpeechCreated, ({ speechHandle }) => {
      this.unfinished.add(speechHandle);
      speechHandle.addDoneCallback(() => this.unfinished.delete(speechHandle));
    });
  }

  /** LiveKit lets a reply whose tool is still running carry on, and copies the conversation before that reply is stored (agents-js#2438). */
  override async onUserTurnCompleted(
    turn: llm.ChatContext,
    message: llm.ChatMessage,
  ): Promise<void> {
    // The reply LiveKit has already begun for this turn is not scheduled yet.
    const earlier = [...this.unfinished].filter(({ scheduled }) => scheduled);
    for (const speech of earlier) if (speech.allowInterruptions) speech.interrupt();
    await Promise.all(earlier.map((speech) => speech.waitForPlayout()));
    const known = new Set(turn.items.map(({ id }) => id));
    turn.insert(this.chatCtx.items.filter(({ id }) => !known.has(id)));
    // LiveKit orders the conversation by time, and these words answer all of the above.
    message.createdAt = Date.now();
  }

  /** Every spoken word passes through here, which is where the turn rule holds. */
  override async llmNode(
    chatCtx: llm.ChatContext,
    toolCtx: llm.ToolContext,
    modelSettings: voice.ModelSettings,
  ) {
    const source = await voice.Agent.default.llmNode(
      this,
      chatCtx,
      toolCtx,
      modelSettings,
    );
    if (!source) return null;
    // The cast is only for `ReadableStream`'s invariant generic; the transform
    // preserves the element type.
    return suppressSpeechOnToolTurns(source as ReadableStream<unknown>) as typeof source;
  }
}
