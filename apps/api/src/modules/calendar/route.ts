import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { auth } from "../../auth.ts";
import { getGoogleAccessToken } from "../../providers/google-access.ts";
import { updateBusiness } from "../../repositories/businesses.ts";
import { CALENDAR_SCOPES, listOwnedCalendars } from "../../providers/calendar.ts";
import { calendarSelectSchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body } from "../../validate.ts";

/** Every calendar a booking could go into today, asked of Google rather than remembered. */
async function listBookableCalendars(userId: string, headers: Headers) {
  const linked = (await auth.api.listUserAccounts({ headers })).filter((account) =>
    CALENDAR_SCOPES.every((scope) => account.scopes.includes(scope)),
  );
  const calendars = await Promise.all(
    linked.map(async ({ id: accountId }) => {
      const token = await getGoogleAccessToken(userId, accountId);
      const owned = token && (await listOwnedCalendars(token));
      return (owned || []).map((calendar) => ({ ...calendar, accountId }));
    }),
  );
  return calendars.flat();
}

export const calendar = new Hono<BusinessEnv>()
  .get("/", async (c) => {
    const { calendarAccountId, calendarExternalId } = c.get("business");
    const calendars = await listBookableCalendars(c.get("userId"), c.req.raw.headers);
    const connected = calendars.find(
      ({ accountId, id }) => accountId === calendarAccountId && id === calendarExternalId,
    );
    return c.json({
      /** What the dashboard asks Google for when it links an account. */
      scopes: CALENDAR_SCOPES,
      calendars,
      connected: connected ?? null,
      broken: calendarAccountId !== null && !connected,
    });
  })
  .patch("/", body(calendarSelectSchema), async (c) => {
    const { accountId, calendarId } = c.req.valid("json");
    const calendars = await listBookableCalendars(c.get("userId"), c.req.raw.headers);
    if (
      !calendars.some(
        (option) => option.accountId === accountId && option.id === calendarId,
      )
    ) {
      throw new ApiError(409, "That calendar isn't available any more. Choose another.");
    }

    await updateBusiness(c.get("business").id, {
      calendarAccountId: accountId,
      calendarExternalId: calendarId,
    });
    return c.body(null, 204);
  })
  // The Google account stays linked, since it can also be how the owner signs in.
  .delete("/", async (c) => {
    await updateBusiness(c.get("business").id, {
      calendarAccountId: null,
      calendarExternalId: null,
    });
    return c.body(null, 204);
  });
