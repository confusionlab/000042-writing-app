import { OrganizationShell } from "@/components/workspace/organization-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default async function FolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;

  return <OrganizationShell activeFolderId={folderId} serviceStatus={getAppServiceStatus()} />;
}
