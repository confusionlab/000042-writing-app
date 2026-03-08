import type { ReactNode } from "react";

import { WorkspaceAppBoundary } from "@/components/workspace/app-boundary";
import { getAppServiceStatus } from "@/lib/service-status";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceAppBoundary serviceStatus={getAppServiceStatus()}>
      {children}
    </WorkspaceAppBoundary>
  );
}
