import { redirect } from "next/navigation";

export default async function FolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  await params;
  redirect("/");
}
