import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default function WorkspaceRootPage() {
  return <WorkspaceShell serviceStatus={getAppServiceStatus()} />;
}
