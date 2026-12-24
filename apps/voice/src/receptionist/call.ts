import type { Logger } from "pino";
import type { CallApi, OpenedCall, Service } from "../api.ts";

/** A time the agent offered, and what it was offered for. */
type OfferedTime = {
  service: Service;
  start: string;
  /** Made with the offer, so a booking asked for twice is made once. */
  appointmentId: string;
};

/** One call, for as long as it lasts. */
export type Call = OpenedCall & {
  api: CallApi;
  log: Logger;
  /** Handles the model can name, so it never makes up a time. */
  offered: Map<string, OfferedTime>;
  /** The appointments the model has been told of, which are the only ones it can cancel. */
  known: Set<string>;
  wasBooked: boolean;
  wasEscalated: boolean;
};

export function startCall(opened: OpenedCall, api: CallApi, log: Logger): Call {
  return {
    ...opened,
    api,
    log,
    offered: new Map(),
    known: new Set(),
    wasBooked: false,
    wasEscalated: false,
  };
}
