import { z } from "zod";
import { parseEnv } from "@receptionist/core/env.js";

const envSchema = z.object({ PORT: z.coerce.number().int().positive() });

export const env = parseEnv(envSchema, process.env);
