import { fileURLToPath } from "node:url";
import {
  audioFramesFromFile,
  cli,
  defineAgent,
  ServerOptions,
  voice,
  type JobContext,
} from "@livekit/agents";
import { openCall } from "./api.ts";
import { env } from "./env.ts";
import { log } from "./log.ts";
import { ReceptionistAgent } from "./receptionist/agent.ts";
import { startCall, type Call } from "./receptionist/call.ts";
import { endCall } from "./session/end-call.ts";
import {
  buildInputOptions,
  buildSessionOptions,
  namesToHear,
} from "./session/pipeline.ts";
import { replyTimesOf } from "./session/reply-times.ts";
import { hangUpOnSilence } from "./session/silence.ts";
import { whoIsCalling } from "./session/who-is-calling.ts";

const CANNOT_ANSWER =
  "We can't take your call right now. Please call back in a few minutes.";

/** The same sentence, recorded, since nobody can say yet which voice the owner chose. */
const CANNOT_ANSWER_AUDIO = fileURLToPath(
  new URL("./session/cannot-answer.ogg", import.meta.url),
);

const SAY_AGAIN = "I'm having trouble on my side. Could you say that again?";

/** LiveKit gives each call a process of its own, so this holds one call. */
type LiveCall = {
  call: Call;
  session: voice.AgentSession;
  closeReason: voice.CloseEvent["reason"] | null;
};

type ProcessData = { live?: LiveCall };

/** Says one sentence and hangs up, so a caller never hears silence. */
async function apologise(ctx: JobContext<ProcessData>, isTest: boolean): Promise<void> {
  const session = new voice.AgentSession({});
  await session.start({
    agent: new voice.Agent({ instructions: "" }),
    room: ctx.room,
    inputOptions: buildInputOptions(isTest),
    record: false,
  });
  await session
    .say(CANNOT_ANSWER, {
      audio: audioFramesFromFile(CANNOT_ANSWER_AUDIO),
      allowInterruptions: false,
    })
    .waitForPlayout();
  ctx.shutdown("the call could not be opened");
}

/** A reply is scheduled, allowed and then spoken. Each failure sounds like silence, so these events name it. */
function followSpeech(session: voice.AgentSession, call: Call): void {
  session.on(voice.AgentSessionEventTypes.SpeechCreated, ({ source, userInitiated }) => {
    call.log.info({ source, userInitiated }, "Scheduled a reply");
  });
  session.on(voice.AgentSessionEventTypes.AgentFalseInterruption, () => {
    call.log.warn("Stopped speaking for something other than the caller");
  });
  session.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
    call.log.error(
      {
        err: "error" in error ? error.error : error,
        type: error.type,
        source: error.label,
        recoverable: error.recoverable,
      },
      "Failed in the speech pipeline",
    );
    if (error.recoverable) return;
    // LiveKit has already tried again by itself, and ends the call after a few of these.
    if (error.type === "llm_error") session.say(SAY_AGAIN);
    // Without a voice there is only silence, so the caller is let go to ring again.
    if (error.type === "tts_error") {
      session.shutdown({ drain: false, reason: voice.CloseReason.ERROR });
    }
  });
}

export default defineAgent<ProcessData>({
  entry: async (ctx) => {
    await ctx.connect();
    const { attributes } = await ctx.waitForParticipant();
    const joined = whoIsCalling(attributes);
    if (!joined) {
      log.error("Could not answer a call that names no number");
      ctx.shutdown("the call names no number");
      return;
    }

    const isTest = "testBusinessId" in joined;
    const callId = crypto.randomUUID();
    let call: Call;
    try {
      const open = await openCall({ callId, roomName: ctx.room.name ?? "", ...joined });
      call = startCall(open, log.child({ callId, businessId: open.opened.business.id }));
    } catch (err) {
      log.error({ err, callId }, "Could not open the call");
      await apologise(ctx, isTest);
      return;
    }

    const names = namesToHear(
      call.business.name,
      call.services.map((s) => s.name),
    );
    const session = new voice.AgentSession(buildSessionOptions(call.models, names));
    const live: LiveCall = { call, session, closeReason: null };
    ctx.proc.userData.live = live;

    session.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
      live.closeReason = reason;
      // Ends the job, and `onSessionEnd` then saves the call.
      ctx.shutdown(reason);
    });
    followSpeech(session, call);
    hangUpOnSilence(session);

    await session.start({
      agent: new ReceptionistAgent(call),
      room: ctx.room,
      inputOptions: buildInputOptions(isTest),
      // Left out, the LiveKit project's own setting decides, and could upload audio.
      record: false,
    });
    session.say(call.greeting, { allowInterruptions: false });
  },

  onSessionEnd: async (ctx) => {
    const { live } = ctx.proc.userData;
    if (!live) return;
    const { call, session, closeReason } = live;
    await endCall(call, session.history, closeReason);
    call.log.info({ replyTimes: replyTimesOf(session.history) }, "Finished the call");
  },
});

if (import.meta.main) log.info("Started the agent");

/** How long a stopped worker lets its calls go on. `compose.yaml` waits longer, so that they are saved as well. */
const DRAIN_MS = 10 * 60 * 1_000;

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: "receptionist",
    drainTimeout: DRAIN_MS,
    wsURL: env.LIVEKIT_URL,
    apiKey: env.LIVEKIT_API_KEY,
    apiSecret: env.LIVEKIT_API_SECRET,
  }),
);
