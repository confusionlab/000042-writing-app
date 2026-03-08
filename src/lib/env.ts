import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_CONVEX_URL: z.string().url().optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.string().url().optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
});

const parsedPublicEnv = publicEnvSchema.safeParse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
});

export const publicEnv = parsedPublicEnv.success ? parsedPublicEnv.data : {};

export const publicServiceState = {
  clerk: Boolean(publicEnv.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
  convex: Boolean(publicEnv.NEXT_PUBLIC_CONVEX_URL),
  posthog: Boolean(publicEnv.NEXT_PUBLIC_POSTHOG_HOST && publicEnv.NEXT_PUBLIC_POSTHOG_KEY),
  sentry: Boolean(publicEnv.NEXT_PUBLIC_SENTRY_DSN),
} as const;

export type PublicServiceState = typeof publicServiceState;
