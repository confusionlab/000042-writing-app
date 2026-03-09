import { z } from "zod";

const optionalUrl = z.union([z.string().url(), z.literal("")]).optional();

const publicEnvSchema = {
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: optionalUrl,
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: optionalUrl,
  NEXT_PUBLIC_CONVEX_URL: z.string().url().optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.string().url().optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
} as const;

const rawPublicEnv = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL,
  NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
};

type PublicEnv = Partial<{
  -readonly [Key in keyof typeof publicEnvSchema]: z.infer<(typeof publicEnvSchema)[Key]>;
}>;

function parsePublicEnv(): PublicEnv {
  const parsed: PublicEnv = {};

  for (const [key, schema] of Object.entries(publicEnvSchema) as Array<
    [keyof typeof publicEnvSchema, (typeof publicEnvSchema)[keyof typeof publicEnvSchema]]
  >) {
    const result = schema.safeParse(rawPublicEnv[key]);

    if (result.success && result.data !== undefined) {
      parsed[key] = result.data;
    }
  }

  return parsed;
}

export const publicEnv = parsePublicEnv();

export const publicServiceState = {
  clerk: Boolean(publicEnv.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
  convex: Boolean(publicEnv.NEXT_PUBLIC_CONVEX_URL),
  posthog: Boolean(publicEnv.NEXT_PUBLIC_POSTHOG_HOST && publicEnv.NEXT_PUBLIC_POSTHOG_KEY),
  sentry: Boolean(publicEnv.NEXT_PUBLIC_SENTRY_DSN),
} as const;

export type PublicServiceState = typeof publicServiceState;
