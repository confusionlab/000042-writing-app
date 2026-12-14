"use client";

import type { PropsWithChildren } from "react";

import { useAuth } from "@clerk/nextjs";

import { type AppServiceStatus } from "@/lib/service-status";

import { WorkspaceSync } from "./workspace-sync";

export function WorkspaceAppBoundary({
  children,
  serviceStatus,
}: PropsWithChildren<{ serviceStatus: AppServiceStatus }>) {
  if (!serviceStatus.clerk) {
    return children;
  }

  return (
    <WorkspaceAppBoundaryInner convexEnabled={serviceStatus.convex}>
      {children}
    </WorkspaceAppBoundaryInner>
  );
}

function WorkspaceAppBoundaryInner({
  children,
  convexEnabled,
}: PropsWithChildren<{ convexEnabled: boolean }>) {
  useAuth();

  return (
    <>
      <WorkspaceSync convexEnabled={convexEnabled} />
      {children}
    </>
  );
}
