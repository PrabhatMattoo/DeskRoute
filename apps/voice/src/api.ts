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

/** Covers the few seconds an API restart takes. */
const RETRY_AFTER_MS = [300, 1_000, 3_000];

const isRestarting = (status: number) => status >= 502 && status <= 504;

/** Sends again only when nothing answered. Every request here is safe to send twice. */
async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  for (const wait of [...RETRY_AFTER_MS, null]) {
    try {
      const res = await fetch(input, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (wait === null || !isRestarting(res.status)) return res;
    } catch (err) {
      const timedOut = err instanceof DOMException && err.name === "TimeoutError";
      if (wait === null || timedOut) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  throw new Error("unreachable");
}

function connectToApi(token: string, send: typeof fetch = fetchWithRetry) {
  return hc<AppRoutes>(`${env.API_URL}/api`, {
    fetch: send,
    // The API's cross-site check refuses a request with no content type.
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  }).agent;
}

type Api = ReturnType<typeof connectToApi>;

/** The requests a call may make, once it is open. */
export type CallApi = Api["call"];

type OpenCallRequest = InferRequestType<Api["calls"]["$post"]>["json"];

/** What the API knows about the business and the caller when the call opens. */
export type OpenedCall = InferResponseType<Api["calls"]["$post"], 200>;

export type Service = OpenedCall["services"][number];

export type CallEnding = InferRequestType<CallApi["end"]["$post"]>["json"];

export type TranscriptEntry = CallEnding["transcript"][number];

export async function openCall(
  request: OpenCallRequest,
  send?: typeof fetch,
): Promise<{ opened: OpenedCall; api: CallApi }> {
  const opened = await parseResponse(
    connectToApi(env.AGENT_API_KEY, send).calls.$post({ json: request }),
  );
  return { opened, api: connectToApi(opened.pass, send).call };
}
