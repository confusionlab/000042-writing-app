import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string; folderId: string }>;
}) {
  const { documentId, folderId } = await params;

  return (
    <WorkspaceShell
      activeDocumentId={documentId}
      activeFolderId={folderId}
      serviceStatus={getAppServiceStatus()}
    />
  );
}
