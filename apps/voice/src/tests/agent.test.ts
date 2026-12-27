import { ReadableStream } from "node:stream/web";
import { initializeLogger, llm, voice } from "@livekit/agents";
import { AudioFrame } from "@livekit/rtc-node";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ReceptionistAgent } from "../receptionist/agent.ts";
import { startCall } from "../receptionist/call.ts";
import { makeOpenedCall } from "./helpers/fixtures.ts";

initializeLogger({ pretty: false, level: "silent" });

const SAMPLE_RATE = 24_000;
const HEARD = "We offer Haircut for $45,";

const saidByCaller = (content: string) =>
  llm.ChatMessage.create({ role: "user", content });

/** A speaker whose caller hears only the first words before cutting in, and which reports that a moment later. */
class InterruptedSpeaker extends voice.AudioOutput {
  constructor() {
    super(SAMPLE_RATE);
  }

  override async captureFrame(frame: AudioFrame): Promise<void> {
    await super.captureFrame(frame);
    this.onPlaybackStarted(Date.now());
  }

  clearBuffer(): void {
    setTimeout(() => {
      this.onPlaybackFinished({
        playbackPosition: 0.02,
        interrupted: true,
        synchronizedTranscript: HEARD,
      });
    }, 5);
  }
}

it("tells the model what the caller heard before they cut in", async () => {
  const opened = makeOpenedCall();
  // Nothing here reaches the API or the log.
  const agent = new ReceptionistAgent(startCall({ opened } as never, {} as never));
  const session = new voice.AgentSession({});
  const speaker = new InterruptedSpeaker();
  const started = vi.fn();
  speaker.on(voice.AudioOutput.EVENT_PLAYBACK_STARTED, started);
  session.output.audio = speaker;
  await session.start({ agent });
  onTestFinished(() => session.close());

  session.say(`${HEARD} Colour for $120, and Blow dry for $35.`, {
    audio: new ReadableStream<AudioFrame>({
      start(controller) {
        controller.enqueue(new AudioFrame(new Int16Array(480), SAMPLE_RATE, 1, 480));
        controller.close();
      },
    }),
  });
  await vi.waitFor(() => expect(started).toHaveBeenCalled());

  session.interrupt();
  const turn = agent.chatCtx.copy();
  await agent.onUserTurnCompleted(turn, saidByCaller("And how long is it?"));

  expect(turn.items.at(-1)).toMatchObject({ role: "assistant", content: [HEARD] });
});

describe("a caller who adds words while a tool runs", () => {
  const ASKED = "When am I booked on Wednesday?";
  const ADDED = "The one for a colour.";
  const REPLY = "This is what the tool found.";

  /** Starts a reply that calls one tool, and holds the API's answer back until it is let go. */
  async function askDuringTool(tool: string, args: Record<string, unknown>) {
    const answer = Promise.withResolvers<Response>();
    const request = vi.fn(() => answer.promise);
    const api = { appointments: { $get: request }, questions: { $post: request } };
    const agent = new ReceptionistAgent(
      startCall({ opened: makeOpenedCall(), api } as never, {} as never),
    );
    const model = new voice.testing.FakeLLM([
      { input: ASKED, toolCalls: [{ name: tool, args }] },
    ]);
    const lookup = model.lookup.bind(model);
    model.lookup = (input) => lookup(input) ?? { input, content: REPLY };
    const session = new voice.AgentSession({ llm: model });
    await session.start({ agent });
    onTestFinished(() => session.close());

    session.generateReply({ userInput: ASKED });
    await vi.waitFor(() => expect(request).toHaveBeenCalled());

    const turn = agent.chatCtx.copy();
    const added = saidByCaller(ADDED);
    const ready = agent.onUserTurnCompleted(turn, added);
    setTimeout(() => answer.resolve(Response.json([])), 20);
    await ready;
    turn.insert(added);
    return turn.items.flatMap((item) => {
      if (item.type === "message")
        return item.role === "system" ? [] : [item.textContent];
      return item.type === "function_call_output" ? ["the result"] : [];
    });
  }

  it("is answered once, by a reply that knows what a lookup found", async () => {
    const heard = await askDuringTool("lookupAppointments", { date: "2026-10-07" });
    expect(heard).toEqual([ASKED, "the result", ADDED]);
  });

  it("is told what was saved before the new words are answered", async () => {
    const heard = await askDuringTool("leaveQuestion", {
      question: "Do you validate parking?",
      callerName: "Dana",
    });
    expect(heard).toEqual([ASKED, "the result", REPLY, ADDED]);
  });
});
