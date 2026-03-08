"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { FileText, FolderOpen, Plus } from "lucide-react";

import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { Button } from "@/components/ui/button";
import { type AppServiceStatus } from "@/lib/service-status";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { cn, formatTimestamp } from "@/lib/utils";

type OrganizationShellProps = {
  serviceStatus: AppServiceStatus;
};

export function OrganizationShell({ serviceStatus }: OrganizationShellProps) {
  const router = useRouter();
  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const folders = useWorkspaceStore((state) => state.folders);
  const documents = useWorkspaceStore((state) => state.documents);
  const createFolder = useWorkspaceStore((state) => state.createFolder);
  const createDocument = useWorkspaceStore((state) => state.createDocument);

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const selectedFolder = useMemo(
    () => folders.find((folder) => folder.id === selectedFolderId) ?? folders[0] ?? null,
    [folders, selectedFolderId],
  );
  const documentsInFolder = useMemo(
    () =>
      selectedFolder
        ? documents.filter((document) => document.folderId === selectedFolder.id)
        : documents,
    [documents, selectedFolder],
  );

  if (!hydrated || !selectedFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm uppercase tracking-[0.18em] text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

  const createNewFolder = () => {
    const folderId = createFolder(`New folder ${folders.length + 1}`);
    setSelectedFolderId(folderId);
  };

  const createNewDraft = () => {
    const newDocumentId = createDocument(selectedFolder.id, {
      title: `Untitled draft ${documentsInFolder.length + 1}`,
    });
    router.push(`/${newDocumentId}`);
  };

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="border-b border-line bg-paper-2">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-10">
          <div className="flex flex-wrap gap-3">
            <Button className="gap-2" onClick={createNewDraft} type="button" variant="ink">
              <Plus className="size-4" />
              New draft
            </Button>
            <Button className="gap-2" onClick={createNewFolder} type="button">
              <FolderOpen className="size-4" />
              New folder
            </Button>
          </div>

          <WorkspaceAuthControls clerkEnabled={serviceStatus.clerk} />
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-[1500px] gap-6 px-6 py-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-10">
        <aside className="space-y-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Folders</div>

          <div className="space-y-3">
            {folders.map((folder) => (
              <button
                key={folder.id}
                className={cn(
                  "block w-full border p-4 text-left transition",
                  folder.id === selectedFolder.id
                    ? "border-ink bg-paper text-ink"
                    : "border-line bg-paper-2 text-muted hover:bg-paper",
                )}
                onClick={() => setSelectedFolderId(folder.id)}
                type="button"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <FolderOpen className="size-4" />
                    <div className="font-medium">{folder.name}</div>
                  </div>
                  <div className="text-[11px] uppercase tracking-[0.16em]">
                    {documents.filter((document) => document.folderId === folder.id).length}
                  </div>
                </div>
                {folder.description ? (
                  <div className="mt-3 text-sm leading-7">{folder.description}</div>
                ) : null}
              </button>
            ))}
          </div>
        </aside>

        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4 border border-line bg-paper p-6">
            <h2 className="font-serif text-4xl tracking-[-0.04em]">{selectedFolder.name}</h2>
            <Button onClick={createNewDraft} type="button" variant="ink">
              Create draft here
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {documentsInFolder.map((document) => (
              <button
                key={document.id}
                className="group flex h-full flex-col justify-between border border-line bg-paper p-5 text-left transition hover:-translate-y-0.5 hover:border-ink"
                onClick={() => router.push(`/${document.id}`)}
                type="button"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <FileText className="size-4 text-muted" />
                    <div className="font-serif text-3xl leading-tight tracking-[-0.03em]">{document.title}</div>
                  </div>
                  <div className="line-clamp-3 text-sm leading-7 text-muted">
                    {document.thesis || "No thesis yet. Open the draft to define the argument and start shaping it."}
                  </div>
                </div>

                <div className="mt-8 text-[11px] uppercase tracking-[0.16em] text-muted">
                  Updated {formatTimestamp(document.updatedAt)}
                </div>
              </button>
            ))}
          </div>

          {documentsInFolder.length === 0 ? (
            <div className="border border-dashed border-line bg-paper-2 p-8 text-sm leading-7 text-muted">
              This folder is empty. Create a draft to start writing.
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
