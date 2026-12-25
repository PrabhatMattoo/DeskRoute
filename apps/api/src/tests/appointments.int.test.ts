import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAppointment } from "../repositories/appointments.ts";
import { makeOpenBusiness, openCall } from "./helpers/calls.ts";
import { makeAppointment, makeBusiness, makeService } from "./helpers/factories.ts";

const at = (time: string) => new Date(`2026-10-08T${time}:00Z`);

/** `appointments_no_overlap` is SQL written by hand, so its edges are ours to prove. */
describe("appointments_no_overlap", () => {
  async function setUp() {
    const { business, number } = await makeOpenBusiness();
    const { callId } = await openCall(number);
    const service = await makeService(business.id);
    const claim = async (start: string, end: string) =>
      (await createAppointment(business.id, {
        id: randomUUID(),
        callId,
        callerId: null,
        callerPhone: null,
        callerName: null,
        serviceId: service.id,
        serviceName: service.name,
        startTime: at(start),
        endTime: at(end),
        blockStart: at(start),
        blockEnd: at(end),
        status: "confirmed",
      })) !== null;
    return { business, claim };
  }

  it("refuses an overlap and allows two that only touch", async () => {
    const { claim } = await setUp();
    expect(await claim("14:00", "15:00")).toBe(true);
    expect(await claim("14:30", "15:30")).toBe(false);
    expect(await claim("15:00", "16:00")).toBe(true);
  });

  it("lets a request without a block, a cancelled booking and another business stand beside one", async () => {
    const { business, claim } = await setUp();
    const block = { blockStart: at("14:00"), blockEnd: at("15:00") };
    await makeAppointment(business.id, { status: "requested" });
    await makeAppointment(business.id, { ...block, status: "cancelled" });
    await makeAppointment((await makeBusiness()).id, block);

    expect(await claim("14:00", "15:00")).toBe(true);
  });
});
