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

  /** LiveKit copies the conversation before it stores a reply the caller cut short (agents-js#2438), so the model would not know what it had said. */
  override async onUserTurnCompleted(turn: llm.ChatContext): Promise<void> {
    const cutShort = [...this.unfinished].filter(({ interrupted }) => interrupted);
    await Promise.all(cutShort.map((speech) => speech.waitForPlayout()));
    const known = new Set(turn.items.map(({ id }) => id));
    turn.insert(this.chatCtx.items.filter(({ id }) => !known.has(id)));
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
