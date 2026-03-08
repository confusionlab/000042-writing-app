import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default async function FolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;

  return <WorkspaceShell activeFolderId={folderId} serviceStatus={getAppServiceStatus()} />;
}
