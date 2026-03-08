"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ChevronRight, FileText, FolderOpen, Plus } from "lucide-react";

import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { Button } from "@/components/ui/button";
import { type Folder } from "@/lib/domain/schema";
import { WORKSPACE_ROOT_NAME } from "@/lib/domain/schema";
import { type AppServiceStatus } from "@/lib/service-status";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { formatTimestamp } from "@/lib/utils";

type OrganizationShellProps = {
  serviceStatus: AppServiceStatus;
};

type ExplorerItem =
  | {
      description?: string;
      id: string;
      kind: "folder";
      label: string;
      updatedAt: string;
    }
  | {
      id: string;
      kind: "document";
      label: string;
      updatedAt: string;
    };

function findRootFolder(folders: Folder[]) {
  return (
    folders.find((folder) => !folder.parentId && folder.name === WORKSPACE_ROOT_NAME) ??
    folders.find((folder) => !folder.parentId) ??
    null
  );
}

export function OrganizationShell({ serviceStatus }: OrganizationShellProps) {
  const router = useRouter();
  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const folders = useWorkspaceStore((state) => state.folders);
  const documents = useWorkspaceStore((state) => state.documents);
  const createFolder = useWorkspaceStore((state) => state.createFolder);
  const createDocument = useWorkspaceStore((state) => state.createDocument);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);

  const rootFolder = useMemo(() => findRootFolder(folders), [folders]);
  const foldersById = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);
  const activeFolderId =
    currentFolderId && foldersById.has(currentFolderId) ? currentFolderId : rootFolder?.id ?? null;
  const currentFolder = (activeFolderId ? foldersById.get(activeFolderId) : undefined) ?? rootFolder ?? null;

  const childFolders = useMemo(
    () =>
      folders
        .filter((folder) => folder.parentId === currentFolder?.id)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [currentFolder?.id, folders],
  );
  const currentDocuments = useMemo(
    () =>
      documents
        .filter((document) => document.folderId === currentFolder?.id)
        .sort((left, right) => left.title.localeCompare(right.title)),
    [currentFolder?.id, documents],
  );

  const breadcrumb = useMemo(() => {
    if (!currentFolder || !rootFolder) {
      return [];
    }

    const path: Folder[] = [];
    let cursor: Folder | undefined = currentFolder;
    const visited = new Set<string>();

    while (cursor && !visited.has(cursor.id)) {
      path.unshift(cursor);
      visited.add(cursor.id);
      cursor = cursor.parentId ? foldersById.get(cursor.parentId) : undefined;
    }

    if (!path.length || path[0].id !== rootFolder.id) {
      path.unshift(rootFolder);
    }

    return path.filter((folder) => folder.id !== rootFolder.id);
  }, [currentFolder, foldersById, rootFolder]);

  const explorerItems = useMemo<ExplorerItem[]>(
    () => [
      ...childFolders.map((folder) => ({
        description: folder.description,
        id: folder.id,
        kind: "folder" as const,
        label: folder.name,
        updatedAt: folder.updatedAt,
      })),
      ...currentDocuments.map((document) => ({
        id: document.id,
        kind: "document" as const,
        label: document.title,
        updatedAt: document.updatedAt,
      })),
    ],
    [childFolders, currentDocuments],
  );

  if (!hydrated || !rootFolder || !currentFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm uppercase tracking-[0.18em] text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

  const createNewFolder = () => {
    createFolder(`New folder ${childFolders.length + 1}`, { parentId: currentFolder.id });
  };

  const createNewDraft = () => {
    const newDocumentId = createDocument(currentFolder.id, {
      title: `Untitled draft ${currentDocuments.length + 1}`,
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

      <section className="mx-auto w-full max-w-[1500px] px-6 py-8 lg:px-10">
        <div className="border border-line bg-paper">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
            <nav className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted">
              {breadcrumb.length ? (
                breadcrumb.map((folder, index) => (
                  <div key={folder.id} className="flex items-center gap-2">
                    <button
                      className="hover:text-ink"
                      onClick={() => setCurrentFolderId(folder.id)}
                      type="button"
                    >
                      {folder.name}
                    </button>
                    {index < breadcrumb.length - 1 ? <ChevronRight className="size-3" /> : null}
                  </div>
                ))
              ) : (
                <span>All files</span>
              )}
            </nav>

            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
              {explorerItems.length} {explorerItems.length === 1 ? "item" : "items"}
            </div>
          </div>

          <div className="divide-y divide-line">
            {explorerItems.map((item) =>
              item.kind === "folder" ? (
                <button
                  key={item.id}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2"
                  onClick={() => setCurrentFolderId(item.id)}
                  type="button"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <FolderOpen className="size-4 shrink-0 text-muted" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.label}</div>
                      {item.description ? (
                        <div className="truncate text-sm text-muted">{item.description}</div>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0 text-[11px] uppercase tracking-[0.16em] text-muted">
                    Updated {formatTimestamp(item.updatedAt)}
                  </div>
                </button>
              ) : (
                <button
                  key={item.id}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2"
                  onClick={() => router.push(`/${item.id}`)}
                  type="button"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <FileText className="size-4 shrink-0 text-muted" />
                    <div className="truncate font-medium">{item.label}</div>
                  </div>
                  <div className="shrink-0 text-[11px] uppercase tracking-[0.16em] text-muted">
                    Updated {formatTimestamp(item.updatedAt)}
                  </div>
                </button>
              ),
            )}

            {explorerItems.length === 0 ? (
              <div className="px-5 py-10 text-sm text-muted">
                This folder is empty. Create a draft or make a subfolder here.
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
