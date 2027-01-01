import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import { auth, googleConfigured } from "../../auth.ts";
import { getGoogleAccessToken } from "../../providers/google-access.ts";
import { chooseCalendar } from "../../repositories/businesses.ts";
import { CALENDAR_SCOPES, listOwnedCalendars } from "../../providers/calendar.ts";
import { calendarSelectSchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body } from "../../validate.ts";

/** Every calendar a booking could go into today, asked of Google rather than remembered. */
async function listBookableCalendars(userId: string, headers: Headers) {
  const google = (await auth.api.listUserAccounts({ headers })).filter(
    ({ providerId }) => providerId === "google",
  );
  const linked = google.filter((account) =>
    CALENDAR_SCOPES.every((scope) => account.scopes.includes(scope)),
  );
  const calendars = await Promise.all(
    linked.map(async ({ id: accountId }) => {
      const token = await getGoogleAccessToken(userId, accountId);
      const owned = token && (await listOwnedCalendars(token));
      return (owned || []).map((calendar) => ({ ...calendar, accountId }));
    }),
  );
  return {
    calendars: calendars.flat(),
    /** Google lets a person untick what an app asks for, and says nothing of it. */
    isMissingPermission: google.length > 0 && linked.length === 0,
  };
}

export const calendar = new Hono<BusinessEnv>()
  .get("/", async (c) => {
    const { calendarAccountId, calendarExternalId } = c.get("business");
    const { calendars, isMissingPermission } = await listBookableCalendars(
      c.get("userId"),
      c.req.raw.headers,
    );
    const connected = calendars.find(
      ({ accountId, id }) => accountId === calendarAccountId && id === calendarExternalId,
    );
    return c.json({
      googleConfigured,
      /** What the dashboard asks Google for when it links an account. */
      scopes: CALENDAR_SCOPES,
      calendars,
      connected: connected ?? null,
      isMissingPermission,
      broken: calendarAccountId !== null && !connected,
    });
  })
  .patch("/", body(calendarSelectSchema), async (c) => {
    const { accountId, calendarId } = c.req.valid("json");
    const { calendars } = await listBookableCalendars(c.get("userId"), c.req.raw.headers);
    if (
      !calendars.some(
        (option) => option.accountId === accountId && option.id === calendarId,
      )
    ) {
      throw new ApiError(409, "That calendar isn't available. Choose another calendar.");
    }

    await chooseCalendar(c.get("business"), { accountId, calendarId });
    return c.body(null, 204);
  })
  // The Google account stays linked, so choosing a calendar again needs no new consent.
  .delete("/", async (c) => {
    await chooseCalendar(c.get("business"), null);
    return c.body(null, 204);
  });
