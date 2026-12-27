import {
  hc,
  parseResponse,
  type InferRequestType,
  type InferResponseType,
} from "hono/client";
import type { AppRoutes } from "api/routes";
import { env } from "./env.ts";

/** Longer than the slowest booking, which asks Google twice. */
const TIMEOUT_MS = 20_000;

type Patience = { waitsMs: number[]; retriesTimeouts: boolean };

/** Covers the few seconds an API restart takes, while a caller waits. */
const DURING_CALL: Patience = { waitsMs: [300, 1_000, 3_000], retriesTimeouts: false };

/** Nobody waits once the call is over, and LiveKit allows five minutes to save it. */
const AFTER_CALL: Patience = {
  waitsMs: [300, 1_000, 3_000, 10_000, 30_000, 60_000, 60_000, 60_000],
  retriesTimeouts: true,
};

const isRestarting = (status: number) => status >= 502 && status <= 504;

/** Sends again only when nothing answered. Every request here is safe to send twice. */
const sendWithRetry =
  ({ waitsMs, retriesTimeouts }: Patience): typeof fetch =>
  async (input, init) => {
    for (const wait of [...waitsMs, null]) {
      try {
        const res = await fetch(input, {
          ...init,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (wait === null || !isRestarting(res.status)) return res;
      } catch (err) {
        const timedOut = err instanceof DOMException && err.name === "TimeoutError";
        if (wait === null || (timedOut && !retriesTimeouts)) throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    throw new Error("unreachable");
  };

function connectToApi(token: string, send: typeof fetch) {
  return hc<AppRoutes>(`${env.API_URL}/api`, {
    fetch: send,
    // The API's cross-site check refuses a request with no content type.
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  }).agent;
}

type Api = ReturnType<typeof connectToApi>;

/** The requests a call may make, once it is open. */
type CallApi = Api["call"];

type OpenCallRequest = InferRequestType<Api["calls"]["$post"]>["json"];

/** What the API knows about the business and the caller when the call opens. */
export type OpenedCall = InferResponseType<Api["calls"]["$post"], 200>;

export type Service = OpenedCall["services"][number];

/** What the caller asked for, apart from the service. */
export type AskedTimes = Omit<
  InferRequestType<CallApi["times"]["$get"]>["query"],
  "serviceId"
>;

export type CallEnding = InferRequestType<CallApi["end"]["$post"]>["json"];

export type TranscriptEntry = CallEnding["transcript"][number];

export type OpenCall = {
  opened: OpenedCall;
  api: CallApi;
  /** The same requests for once the caller has gone, which keep trying for minutes. */
  apiAfterCall: CallApi;
};

export async function openCall(
  request: OpenCallRequest,
  send?: typeof fetch,
): Promise<OpenCall> {
  const duringCall = send ?? sendWithRetry(DURING_CALL);
  const opened = await parseResponse(
    connectToApi(env.AGENT_API_KEY, duringCall).calls.$post({ json: request }),
  );
  return {
    opened,
    api: connectToApi(opened.pass, duringCall).call,
    apiAfterCall: connectToApi(opened.pass, send ?? sendWithRetry(AFTER_CALL)).call,
  };
}
