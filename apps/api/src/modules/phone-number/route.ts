import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { connectPhoneLine, disconnectPhoneLine } from "../../providers/phone-line.ts";
import {
  deletePhoneNumber,
  getPhoneNumber,
  savePhoneNumber,
} from "../../repositories/phone-numbers.ts";
import { phoneNumberSchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body } from "../../validate.ts";

/** LiveKit comes first and our row last, so a failure between them leaves nothing that looks connected. */
export const phoneNumber = new Hono<BusinessEnv>()
  .put("/", body(phoneNumberSchema), async (c) => {
    const businessId = c.get("business").id;
    const { number, forwardedFrom, allowedAddresses } = c.req.valid("json");
    const current = await getPhoneNumber(businessId);
    if (current && current.e164 !== number) {
      throw new ApiError(409, "Remove the number you have before you add another.");
    }

    await connectPhoneLine({ number, allowedAddresses });
    const line = { e164: number, forwardedFrom, allowedAddresses };
    if (!(await savePhoneNumber(businessId, line))) {
      throw new ApiError(409, "That number is connected to another business.");
    }
    return c.body(null, 204);
  })
  .delete("/", async (c) => {
    const businessId = c.get("business").id;
    const current = await getPhoneNumber(businessId);
    if (current) {
      await disconnectPhoneLine(current.e164);
      await deletePhoneNumber(businessId);
    }
    return c.body(null, 204);
  });
