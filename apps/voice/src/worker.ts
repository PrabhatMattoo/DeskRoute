import { fileURLToPath } from "node:url";
import {
  ServerOptions,
  cli,
  defineAgent,
  voice,
  type JobContext,
  type VAD,
} from "@livekit/agents";
import * as silero from "@livekit/agents-plugin-silero";
import { parseResponse } from "hono/client";
import { openCall } from "./api.ts";
import { ReceptionistAgent } from "./receptionist/agent.ts";
import { startCall, type Call } from "./receptionist/call.ts";
import { endCall } from "./session/end-call.ts";
import { CallMetrics } from "./session/metrics.ts";
import { buildKeyterms, buildSessionConfig } from "./session/pipeline.ts";
import { whoIsCalling } from "./session/who-is-calling.ts";

const CANNOT_ANSWER =
  "We can't take your call right now. Please call back in a few minutes.";

/** LiveKit gives each call a process of its own, so this holds one call. */
type ProcessData = {
  vad: VAD;
  live?: {
    call: Call;
    callId: string;
    session: voice.AgentSession;
    closeReason: voice.CloseEvent["reason"] | null;
    metrics: CallMetrics;
  };
};

/** Says one sentence and hangs up, so a caller never hears silence. */
async function apologise(ctx: JobContext<ProcessData>, isTest: boolean): Promise<void> {
  const { sessionOptions, inputOptions } = buildSessionConfig({
    isTest,
    vad: ctx.proc.userData.vad,
  });
  const session = new voice.AgentSession(sessionOptions);
  await session.start({
    agent: new voice.Agent({ instructions: "" }),
    room: ctx.room,
    inputOptions,
    record: false,
  });
  await session.say(CANNOT_ANSWER, { allowInterruptions: false }).waitForPlayout();
  ctx.shutdown("the call could not be opened");
}

/** A reply is scheduled, allowed and then spoken. Each failure sounds like silence, so these events name it. */
function logSpeech(session: voice.AgentSession, callId: string): void {
  session.on(voice.AgentSessionEventTypes.SpeechCreated, ({ source, userInitiated }) => {
    console.log(`[speech] created call=${callId} source=${source} user=${userInitiated}`);
  });
  session.on(voice.AgentSessionEventTypes.AgentFalseInterruption, () => {
    console.warn(`[speech] cut off by something other than the caller call=${callId}`);
  });
  session.on(voice.AgentSessionEventTypes.Error, ({ error, source }) => {
    const cause = "error" in error ? error.error : error;
    console.error(
      `[worker] pipeline error call=${callId} type=${error.type} ` +
        `source=${String(source?.label ?? "unknown")} recoverable=${error.recoverable}:`,
      cause,
    );
  });
}

export default defineAgent<ProcessData>({
  prewarm: async (proc) => {
    proc.userData.vad = await silero.VAD.load();
  },

  entry: async (ctx) => {
    await ctx.connect();
    const { attributes } = await ctx.waitForParticipant();
    const joined = whoIsCalling(attributes);
    if (!joined) {
      console.error("[worker] nobody can be answered, the call names no number");
      ctx.shutdown("the call names no number");
      return;
    }

    const isTest = "testBusinessId" in joined;
    const callId = crypto.randomUUID();
    let call: Call;
    try {
      const { opened, api } = await openCall(
        isTest ? joined : { callId, roomName: ctx.room.name ?? "", ...joined },
      );
      call = startCall(opened, api);
    } catch (err) {
      console.error("[worker] could not open the call:", err);
      await apologise(ctx, isTest);
      return;
    }

    const { sessionOptions, inputOptions } = buildSessionConfig({
      isTest,
      vad: ctx.proc.userData.vad,
      keyterms: buildKeyterms(
        call.business.name,
        call.services.map((s) => s.name),
      ),
    });
    const session = new voice.AgentSession(sessionOptions);
    const live = {
      call,
      callId,
      session,
      closeReason: null as voice.CloseEvent["reason"] | null,
      metrics: new CallMetrics(),
    };
    ctx.proc.userData.live = live;

    session.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
      live.closeReason = reason;
      // Ends the job, and `onSessionEnd` then saves the call.
      ctx.shutdown(reason);
    });
    session.on(voice.AgentSessionEventTypes.MetricsCollected, ({ metrics }) => {
      live.metrics.record(metrics);
    });
    logSpeech(session, callId);

    await session.start({
      agent: new ReceptionistAgent(call),
      room: ctx.room,
      inputOptions,
      // Left out, the LiveKit project's own setting decides, and could upload audio.
      record: false,
    });
    session.say(call.greeting, { allowInterruptions: false });

    // After the greeting starts, which is where the caller is told about it.
    try {
      await parseResponse(call.api.recording.$post());
    } catch (err) {
      console.error("[worker] could not start the recording:", err);
    }
  },

  onSessionEnd: async (ctx) => {
    const { live } = ctx.proc.userData;
    if (!live) return;
    const { call, callId, session, closeReason, metrics } = live;
    metrics.logSummary(callId, call.business.id);
    await endCall(call, session.history, closeReason);
    console.log(`[worker] finished the call ${callId}`);
  },
});

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: "receptionist",
  }),
);
