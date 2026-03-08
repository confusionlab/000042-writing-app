import { OrganizationShell } from "@/components/workspace/organization-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default function WorkspaceRootPage() {
  return <OrganizationShell serviceStatus={getAppServiceStatus()} />;
}
