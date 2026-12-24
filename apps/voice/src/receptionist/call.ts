import type { log } from "@livekit/agents";
import type { CallApi, OpenedCall, Service } from "../api.ts";

/** A time the agent offered, and what it was offered for. */
type OfferedTime = {
  service: Service;
  start: string;
  /** Made with the offer, so asking for the same booking twice books once. */
  appointmentId: string;
};

/** One call, for as long as it lasts. */
export type Call = OpenedCall & {
  api: CallApi;
  /** Writes the call's id on every line. */
  log: ReturnType<typeof log>;
  /** Handles the model can name, so it never makes up a time. */
  offered: Map<string, OfferedTime>;
  /** The bookings read out in this call, which are the only ones it can cancel. */
  readOut: Set<string>;
  wasBooked: boolean;
  wasEscalated: boolean;
};

export function startCall(opened: OpenedCall, api: CallApi, log: Call["log"]): Call {
  return {
    ...opened,
    api,
    log,
    offered: new Map(),
    readOut: new Set(),
    wasBooked: false,
    wasEscalated: false,
  };
}
