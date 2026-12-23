import { clerkMiddleware, getAuth } from "@clerk/hono";
import { createMiddleware } from "hono/factory";
import { resolveAgentByClerkUserId } from "@receptionist/core/repositories/agents.js";
import type { AppEnv, UserEnv } from "../types.js";

// Verifies the Clerk JWT on every request — reads CLERK_SECRET_KEY from env automatically
export const clerkAuth = clerkMiddleware();

/** Runs before any validator, so nobody signed out has a body parsed. */
export const requireUser = createMiddleware<UserEnv>(async (c, next) => {
  const userId = getAuth(c)?.userId;
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  c.set("userId", userId);
  await next();
});

/** Runs after `requireUser`. */
export const requireAgent = createMiddleware<AppEnv>(async (c, next) => {
  const agent = await resolveAgentByClerkUserId(c.get("userId"));
  if (!agent) return c.json({ error: "Agent not found" }, 404);
  c.set("agentId", agent.id);
  await next();
});
