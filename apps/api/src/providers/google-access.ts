import { isAPIError } from "better-auth/api";
import { auth } from "../auth.ts";

/** Refreshed when it is about to expire. Null once Google no longer honours the link. */
export async function getGoogleAccessToken(
  ownerId: string,
  accountId: string,
): Promise<string | null> {
  try {
    const { accessToken } = await auth.api.getAccessToken({
      body: { accountId, userId: ownerId },
    });
    return accessToken;
  } catch (err) {
    if (isAPIError(err)) return null;
    throw err;
  }
}
