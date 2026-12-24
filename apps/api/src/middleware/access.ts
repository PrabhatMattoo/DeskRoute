import { bearerAuth } from "hono/bearer-auth";
import { createMiddleware } from "hono/factory";
import { ApiError } from "../api-error.ts";
import { auth } from "../auth.ts";
import { readCallPass } from "../call-pass.ts";
import { env } from "../env.ts";
import { getBusinessById, getBusinessByOwner } from "../repositories/businesses.ts";
import type { CallEnv, BusinessEnv, UserEnv } from "../types.ts";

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
export const requireBusiness = createMiddleware<BusinessEnv>(async (c, next) => {
  const business = await getBusinessByOwner(c.get("userId"));
  if (!business) throw new ApiError(404, "No business is set up yet.");
  c.set("business", business);
  await next();
});

/** The agent's own key, which opens a call and does nothing else. */
export const requireAgent = bearerAuth({ token: env.AGENT_API_KEY });

/** The pass that opening a call returned. It decides the business, so the agent never names one. */
export const requireCall = createMiddleware<CallEnv>(async (c, next) => {
  const token = c.req.header("Authorization")?.replace(/^Bearer /, "");
  const call = token && (await readCallPass(token));
  const business = call && (await getBusinessById(call.businessId));
  if (!business) throw new ApiError(401, "This call isn't open.");
  c.set("call", call);
  c.set("business", business);
  await next();
});
