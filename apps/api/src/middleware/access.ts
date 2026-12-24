import { createMiddleware } from "hono/factory";
import { ApiError } from "@receptionist/core/api-error.ts";
import { auth } from "@receptionist/core/auth.ts";
import { getAgentByOwner } from "@receptionist/core/repositories/agents.ts";
import type { AppEnv, UserEnv } from "../types.ts";

/** Runs before any validator, so nobody signed out has a body parsed. */
export const requireUser = createMiddleware<UserEnv>(async (c, next) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
    // Only the browser's own session request can carry the renewed cookie back.
    query: { disableRefresh: true },
  });
  if (!session) throw new ApiError(401, "Sign in to continue.");
  c.set("userId", session.user.id);
  await next();
});

/** Runs after `requireUser`. */
export const requireAgent = createMiddleware<AppEnv>(async (c, next) => {
  const agent = await getAgentByOwner(c.get("userId"));
  if (!agent) throw new ApiError(404, "No business is set up yet.");
  c.set("agent", agent);
  await next();
});
