import { fileURLToPath } from "node:url";
import {
  ServerOptions,
  cli,
  defineAgent,
  log,
  voice,
  type JobContext,
} from "@livekit/agents";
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
type LiveCall = {
  call: Call;
  session: voice.AgentSession;
  closeReason: voice.CloseEvent["reason"] | null;
  metrics: CallMetrics;
};

type ProcessData = { live?: LiveCall };

/** Says one sentence and hangs up, so a caller never hears silence. */
async function apologise(ctx: JobContext<ProcessData>, isTest: boolean): Promise<void> {
  const { sessionOptions, inputOptions } = buildSessionConfig({ isTest });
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
function logSpeech(session: voice.AgentSession, call: Call): void {
  session.on(voice.AgentSessionEventTypes.SpeechCreated, ({ source, userInitiated }) => {
    call.log.info({ source, userInitiated }, "Scheduled a reply");
  });
  session.on(voice.AgentSessionEventTypes.AgentFalseInterruption, () => {
    call.log.warn("Stopped speaking for something other than the caller");
  });
  session.on(voice.AgentSessionEventTypes.Error, ({ error, source }) => {
    call.log.error(
      {
        err: "error" in error ? error.error : error,
        type: error.type,
        source: String(source?.label ?? "unknown"),
        recoverable: error.recoverable,
      },
      "Failed in the speech pipeline",
    );
  });
}

export default defineAgent<ProcessData>({
  entry: async (ctx) => {
    await ctx.connect();
    const { attributes } = await ctx.waitForParticipant();
    const joined = whoIsCalling(attributes);
    if (!joined) {
      log().error("Could not answer a call that names no number");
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
      call = startCall(
        opened,
        api,
        log().child({ callId, businessId: opened.business.id }),
      );
    } catch (err) {
      log().error({ err, callId }, "Could not open the call");
      await apologise(ctx, isTest);
      return;
    }

    const { sessionOptions, inputOptions } = buildSessionConfig({
      isTest,
      keyterms: buildKeyterms(
        call.business.name,
        call.services.map((s) => s.name),
      ),
    });
    const session = new voice.AgentSession(sessionOptions);
    const live: LiveCall = {
      call,
      session,
      closeReason: null,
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
    logSpeech(session, call);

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
      call.log.error({ err }, "Could not start the recording");
    }
  },

  onSessionEnd: async (ctx) => {
    const { live } = ctx.proc.userData;
    if (!live) return;
    const { call, session, closeReason, metrics } = live;
    await endCall(call, session.history, closeReason);
    call.log.info(
      { turns: metrics.turnCount, latency: metrics.report() },
      "Finished the call",
    );
  },
});

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: "receptionist",
  }),
);
