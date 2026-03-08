import { RequireSignIn } from "@/components/workspace/require-sign-in";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { getAppServiceStatus } from "@/lib/service-status";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  const serviceStatus = getAppServiceStatus();

  return (
    <RequireSignIn clerkEnabled={serviceStatus.clerk}>
      <WorkspaceShell activeDocumentId={documentId} serviceStatus={serviceStatus} />
    </RequireSignIn>
  );
}
