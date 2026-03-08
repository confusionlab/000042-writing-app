"use client";

import type { PropsWithChildren } from "react";

import { type AppServiceStatus } from "@/lib/service-status";

import { RequireSignIn } from "./require-sign-in";
import { WorkspaceSync } from "./workspace-sync";

export function WorkspaceAppBoundary({
  children,
  serviceStatus,
}: PropsWithChildren<{ serviceStatus: AppServiceStatus }>) {
  return (
    <RequireSignIn clerkEnabled={serviceStatus.clerk}>
      <WorkspaceSync convexEnabled={serviceStatus.convex} />
      {children}
    </RequireSignIn>
  );
}
