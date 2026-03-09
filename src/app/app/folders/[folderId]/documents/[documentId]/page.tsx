import { redirect } from "next/navigation";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string; folderId: string }>;
}) {
  const { documentId } = await params;

  redirect(`/documents/${documentId}`);
}
