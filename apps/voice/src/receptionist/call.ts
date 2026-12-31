import type { Logger } from "pino";
import type { OpenCall, OpenedCall, Service } from "../api.ts";

/** A time the agent offered, and what it was offered for. */
export type OfferedTime = {
  service: Service;
  start: string;
  /** Made with the offer, so a booking asked for twice is made once. */
  appointmentId: string;
};

/** One call, for as long as it lasts. */
export type Call = OpenedCall &
  Omit<OpenCall, "opened"> & {
    log: Logger;
    /** Handles the model can name, so it never makes up a time. */
    offered: Map<string, OfferedTime>;
    /** The appointments the model has been told of, which are the only ones it can move or cancel. */
    known: Set<string>;
    wasBooked: boolean;
    leftQuestion: boolean;
  };

/** Booking needs a calendar to read and a service to book. */
export const canBook = ({ business, services }: OpenedCall): boolean =>
  business.takesBookings && services.length > 0;

export function startCall({ opened, ...apis }: OpenCall, log: Logger): Call {
  return {
    ...opened,
    ...apis,
    log,
    offered: new Map(),
    known: new Set(),
    wasBooked: false,
    leftQuestion: false,
  };
}
