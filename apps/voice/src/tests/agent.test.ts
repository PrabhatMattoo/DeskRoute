import { ReadableStream } from "node:stream/web";
import { initializeLogger, voice } from "@livekit/agents";
import { AudioFrame } from "@livekit/rtc-node";
import { expect, it, onTestFinished, vi } from "vitest";
import { ReceptionistAgent } from "../receptionist/agent.ts";
import { startCall } from "../receptionist/call.ts";
import { makeOpenedCall } from "./helpers/fixtures.ts";

initializeLogger({ pretty: false, level: "silent" });

const SAMPLE_RATE = 24_000;
const HEARD = "We offer Haircut for $45,";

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
  await agent.onUserTurnCompleted(turn);

  expect(turn.items.at(-1)).toMatchObject({ role: "assistant", content: [HEARD] });
});
