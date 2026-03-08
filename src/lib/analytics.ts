"use client";

import posthog from "posthog-js";

import { publicEnv, publicServiceState } from "@/lib/env";

let initialized = false;

export function initClientAnalytics() {
  if (!publicServiceState.posthog || initialized) {
    return;
  }

  posthog.init(publicEnv.NEXT_PUBLIC_POSTHOG_KEY!, {
    api_host: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
    capture_pageleave: true,
    capture_pageview: true,
    person_profiles: "identified_only",
  });
  initialized = true;
}

export function captureClientEvent(
  name: string,
  properties?: Record<string, string | number | boolean | null | undefined>,
) {
  if (!publicServiceState.posthog) {
    return;
  }

  posthog.capture(name, properties);
}
