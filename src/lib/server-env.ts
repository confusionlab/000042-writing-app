import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  CLERK_SECRET_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_APP_NAME: z.string().default("Writing App"),
  OPENROUTER_MODEL: z.string().default("google/gemini-2.5-flash-lite"),
  SENTRY_AUTH_TOKEN: z.string().optional(),
});

const parsedServerEnv = serverEnvSchema.parse({
  CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  OPENROUTER_APP_NAME: process.env.OPENROUTER_APP_NAME,
  OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
  SENTRY_AUTH_TOKEN: process.env.SENTRY_AUTH_TOKEN,
});

export const serverEnv = parsedServerEnv;

export const serverServiceState = {
  ai: Boolean(parsedServerEnv.OPENROUTER_API_KEY),
  clerk: Boolean(parsedServerEnv.CLERK_SECRET_KEY),
  sentry: Boolean(parsedServerEnv.SENTRY_AUTH_TOKEN),
} as const;
