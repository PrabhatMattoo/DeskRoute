/** Asks a language model to use a tool, in the same way a call will. Booking depends on it. */
import { z } from "zod";
import { ApiError } from "../api-error.ts";
import type { AiProvider } from "../db/schema.ts";
import { reasoningFor } from "../domain/ai-providers.ts";
import { reach } from "./ai-options.ts";

/** Leaves nothing to ask about, or a careful model asks instead. */
const ASKED = "The caller's name is Dana. Save it with the tool.";

const TOOL = {
  name: "saveName",
  description: "Saves the caller's name.",
  parameters: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
    additionalProperties: false,
  },
};

/** Some models take their time on a busy day, and the owner is waiting on purpose. */
const TIMEOUT_MS = 30_000;

/** Room to think and call it, and small enough for an account with little credit. */
const MAX_TOKENS = 1_000;

const chatAnswer = z.object({
  choices: z.array(
    z.object({ message: z.object({ tool_calls: z.array(z.unknown()).nullish() }) }),
  ),
});

const responsesAnswer = z.object({ output: z.array(z.object({ type: z.string() })) });

/** The addresses that take OpenAI's older format, which the others have copied. */
const CHAT_ADDRESSES: Partial<Record<AiProvider, string>> = {
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/chat/completions",
  google: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
};

export async function checkUsesTools(
  provider: AiProvider,
  model: string,
  key: string,
): Promise<void> {
  const effort = reasoningFor(model);
  const chatAddress = CHAT_ADDRESSES[provider];
  const { ok, text } = await reach(
    provider,
    chatAddress ?? "https://api.openai.com/v1/responses",
    {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(
        chatAddress
          ? {
              model,
              messages: [{ role: "user", content: ASKED }],
              tools: [{ type: "function", function: TOOL }],
              max_tokens: MAX_TOKENS,
              ...(effort && { reasoning_effort: effort }),
            }
          : {
              model,
              input: ASKED,
              tools: [{ type: "function", ...TOOL }],
              max_output_tokens: MAX_TOKENS,
              store: false,
              ...(effort && { reasoning: { effort } }),
            },
      ),
    },
  );
  if (ok && usedTool(JSON.parse(text))) return;
  throw new ApiError(
    400,
    "That model didn't pass the booking check. Choose another model.",
  );
}

function usedTool(answer: unknown): boolean {
  const chat = chatAnswer.safeParse(answer);
  if (chat.success) return Boolean(chat.data.choices[0]?.message.tool_calls?.length);
  const responses = responsesAnswer.safeParse(answer);
  return Boolean(responses.data?.output.some(({ type }) => type === "function_call"));
}
