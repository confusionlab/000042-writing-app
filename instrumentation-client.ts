import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";

const hasPostHog = Boolean(
  process.env.NEXT_PUBLIC_POSTHOG_KEY && process.env.NEXT_PUBLIC_POSTHOG_HOST,
);

if (hasPostHog) {
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    capture_pageleave: true,
    capture_pageview: true,
    person_profiles: "identified_only",
  });
}

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    enabled: true,
    tracesSampleRate: 0.2,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
