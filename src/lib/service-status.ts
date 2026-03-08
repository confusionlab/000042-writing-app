import "server-only";

import { publicServiceState } from "@/lib/env";
import { serverServiceState } from "@/lib/server-env";

export function getAppServiceStatus() {
  const clerk = publicServiceState.clerk && serverServiceState.clerk;

  return {
    ai: serverServiceState.ai,
    clerk,
    clerkMisconfigured: publicServiceState.clerk !== serverServiceState.clerk,
    convex: publicServiceState.convex,
    posthog: publicServiceState.posthog,
    sentry: publicServiceState.sentry || serverServiceState.sentry,
  } as const;
}

export type AppServiceStatus = ReturnType<typeof getAppServiceStatus>;
