/** Reads `process.env` only. In development Node loads the `.env` file in the project root into it. */
import { z } from "zod";

const envSchema = z
  .object({
    API_URL: z.url(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
    AGENT_API_KEY: z.string().min(32),
    /** "livekit" shares the gateway with STT and TTS. "openrouter" needs credits. */
    LLM_PROVIDER: z.enum(["livekit", "openrouter"]).default("livekit"),
    /** The model for the conversation and for the summary after it, as its provider writes it. */
    LLM_MODEL: z.string().min(1),
    OPENROUTER_API_KEY: z.string().min(1).optional(),
    OPENROUTER_BASE_URL: z.url().optional(),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.LLM_PROVIDER !== "openrouter") return;
    for (const key of ["OPENROUTER_API_KEY", "OPENROUTER_BASE_URL"] as const) {
      if (!cfg[key]) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "Required when LLM_PROVIDER is openrouter",
        });
      }
    }
  });

/** Blank counts as unset, so `FOO=` falls through to `.optional()` and `.default()`. */
const present = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ""),
);

const parsed = envSchema.safeParse(present);
if (!parsed.success) {
  throw new Error(`invalid environment variables\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
