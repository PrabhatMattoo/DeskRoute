import { voice } from "@livekit/agents";

const STILL_THERE = "Are you still there?";

const HANGING_UP = "I can't hear anyone, so I'll hang up now. Goodbye.";

const TIMES_ASKED = 2;

const FIRST_WAIT_MS = 15_000;

/** Shorter, since the caller has just been asked. */
const NEXT_WAIT_MS = 10_000;

/** An open line costs money until somebody hangs up. Only words count as an answer, since a line is never free of noise. */
export function hangUpOnSilence(session: voice.AgentSession): void {
  const { AgentStateChanged, Close, UserInputTranscribed } = voice.AgentSessionEventTypes;
  let timesAsked = 0;
  let isListening = false;
  let timer: NodeJS.Timeout | undefined;

  const askOrHangUp = () => {
    if (timesAsked < TIMES_ASKED) {
      timesAsked++;
      session.say(STILL_THERE);
      return;
    }
    session.say(HANGING_UP, { allowInterruptions: false });
    // Closes the room once that is said, which ends a phone call and a browser test alike.
    session.shutdown({ drain: true });
  };

  const waitForWords = () => {
    clearTimeout(timer);
    if (!isListening) return;
    timer = setTimeout(askOrHangUp, timesAsked === 0 ? FIRST_WAIT_MS : NEXT_WAIT_MS);
  };

  session.on(AgentStateChanged, ({ newState }) => {
    isListening = newState === "listening";
    waitForWords();
  });
  session.on(UserInputTranscribed, ({ transcript }) => {
    if (!transcript.trim()) return;
    timesAsked = 0;
    waitForWords();
  });
  session.on(Close, () => clearTimeout(timer));
}
