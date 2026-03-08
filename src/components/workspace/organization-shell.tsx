"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  type DragStartEvent,
  type DragEndEvent,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Ellipsis, FileText, FolderOpen, Plus } from "lucide-react";

import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type OutlineResult } from "@/lib/ai/schemas";
import { createEmptyBeat, type Folder } from "@/lib/domain/schema";
import { WORKSPACE_ROOT_NAME } from "@/lib/domain/schema";
import { type AppServiceStatus } from "@/lib/service-status";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { cn, createId, formatTimestamp } from "@/lib/utils";

type OrganizationShellProps = {
  serviceStatus: AppServiceStatus;
};

type ExplorerItem =
  | {
      description?: string;
      id: string;
      key: string;
      kind: "folder";
      label: string;
      updatedLabel: string;
    }
  | {
      id: string;
      key: string;
      kind: "document";
      label: string;
      updatedLabel: string;
    };

async function runAiTask<T>(task: string, payload: unknown) {
  const response = await fetch("/api/ai", {
    body: JSON.stringify({ payload, task }),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(details || "AI request failed.");
  }

  return (await response.json()) as T;
}

function FolderRowPreview({
  description,
  label,
}: {
  description?: string;
  label: string;
}) {
  return (
    <>
      <div className="min-w-0 flex items-center gap-3">
        <FolderOpen className="size-4 shrink-0 text-muted" />
        <div className="min-w-0">
          <div className="truncate font-medium">{label}</div>
          {description ? <div className="truncate text-sm text-muted">{description}</div> : null}
        </div>
      </div>
    </>
  );
}

const FolderRow = memo(function FolderRow({
  description,
  id,
  label,
  onOpenFolder,
  updatedLabel,
}: {
  description?: string;
  id: string;
  label: string;
  onOpenFolder: (folderId: string) => void;
  updatedLabel: string;
}) {
  const { attributes, isDragging, listeners, setNodeRef: setDraggableNodeRef } = useDraggable({
    data: {
      folderId: id,
      type: "folder",
    },
    id: `folder:${id}`,
  });
  const { isOver, setNodeRef: setDroppableNodeRef } = useDroppable({
    data: {
      folderId: id,
      type: "folder",
    },
    id: `folder:${id}`,
  });

  const setNodeRef = (node: HTMLButtonElement | null) => {
    setDraggableNodeRef(node);
    setDroppableNodeRef(node);
  };

  const handleOpen = useCallback(() => {
    onOpenFolder(id);
  }, [id, onOpenFolder]);

  return (
    <button
      ref={setNodeRef}
      className={cn(
        "flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2",
        isDragging && "opacity-35",
        isOver && "bg-sage-soft",
      )}
      onClick={handleOpen}
      type="button"
      {...listeners}
      {...attributes}
    >
      <FolderRowPreview description={description} label={label} />
      <div className="shrink-0 text-[11px] uppercase tracking-[0.16em] text-muted">
        Updated {updatedLabel}
      </div>
    </button>
  );
});

function DocumentRowPreview({
  label,
}: {
  label: string;
}) {
  return (
    <div className="min-w-0 flex items-center gap-3">
      <FileText className="size-4 shrink-0 text-muted" />
      <div className="truncate font-medium">{label}</div>
    </div>
  );
}

const DraggableDocumentRow = memo(function DraggableDocumentRow({
  deleteDocumentById,
  id,
  label,
  onOpenDocument,
  updatedLabel,
}: {
  deleteDocumentById: (documentId: string) => void;
  id: string;
  label: string;
  onOpenDocument: (documentId: string) => void;
  updatedLabel: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    data: {
      documentId: id,
      type: "document",
    },
    id: `document:${id}`,
  });

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [menuOpen]);

  const handleOpen = useCallback(() => {
    onOpenDocument(id);
  }, [id, onOpenDocument]);

  const handleDelete = useCallback(() => {
    deleteDocumentById(id);
  }, [deleteDocumentById, id]);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-full cursor-grab items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2 active:cursor-grabbing",
        isDragging && "opacity-35",
      )}
      onClick={handleOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleOpen();
        }
      }}
      {...listeners}
      {...attributes}
    >
      <DocumentRowPreview label={label} />
      <div className="flex shrink-0 items-center gap-3">
        <div className="text-[11px] uppercase tracking-[0.16em] text-muted">
          Updated {updatedLabel}
        </div>
        <div className="relative" ref={menuRef}>
          <button
            className="inline-flex size-9 items-center justify-center border border-transparent bg-transparent text-muted transition hover:border-line hover:bg-paper"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
            type="button"
          >
            <Ellipsis className="size-4" />
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-full z-20 mt-2 min-w-40 border border-line bg-paper shadow-[0_12px_40px_rgba(15,23,42,0.08)]">
              <button
                className="flex w-full items-center justify-between px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setMenuOpen(false);
                  handleDelete();
                }}
                type="button"
              >
                Delete draft
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
});

function DragPreview({ item }: { item: ExplorerItem }) {
  return (
    <div className="flex min-w-[320px] items-center justify-between gap-4 border border-line bg-paper px-5 py-4 shadow-[0_18px_50px_rgba(15,23,42,0.14)]">
      {item.kind === "folder" ? (
        <FolderRowPreview description={item.description} label={item.label} />
      ) : (
        <DocumentRowPreview label={item.label} />
      )}
      <div className="shrink-0 text-[11px] uppercase tracking-[0.16em] text-muted">
        Updated {item.updatedLabel}
      </div>
    </div>
  );
}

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
  const deleteDocument = useWorkspaceStore((state) => state.deleteDocument);
  const moveDocument = useWorkspaceStore((state) => state.moveDocument);
  const moveFolder = useWorkspaceStore((state) => state.moveFolder);
  const settings = useWorkspaceStore((state) => state.settings);
  const updateRevisionSettings = useWorkspaceStore((state) => state.updateRevisionSettings);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [createFromTextOpen, setCreateFromTextOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<"fromText" | null>(null);
  const [activeDragKey, setActiveDragKey] = useState<string | null>(null);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  useEffect(() => {
    if (!createMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!createMenuRef.current?.contains(event.target as Node)) {
        setCreateMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [createMenuOpen]);

  const rootFolder = useMemo(() => findRootFolder(folders), [folders]);
  const foldersById = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);
  const activeFolderId =
    currentFolderId && foldersById.has(currentFolderId) ? currentFolderId : rootFolder?.id ?? null;
  const currentFolder = (activeFolderId ? foldersById.get(activeFolderId) : undefined) ?? rootFolder ?? null;
  const parentFolder =
    currentFolder?.parentId ? foldersById.get(currentFolder.parentId) ?? rootFolder : null;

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
        key: `folder:${folder.id}`,
        kind: "folder" as const,
        label: folder.name,
        updatedLabel: formatTimestamp(folder.updatedAt),
      })),
      ...currentDocuments.map((document) => ({
        id: document.id,
        key: `document:${document.id}`,
        kind: "document" as const,
        label: document.title,
        updatedLabel: formatTimestamp(document.updatedAt),
      })),
    ],
    [childFolders, currentDocuments],
  );
  const explorerItemsByKey = useMemo(
    () => new Map(explorerItems.map((item) => [item.key, item])),
    [explorerItems],
  );
  const activeDragItem =
    activeDragKey && explorerItemsByKey.has(activeDragKey) ? explorerItemsByKey.get(activeDragKey) ?? null : null;

  const createNewFolder = () => {
    if (!currentFolder) {
      return;
    }

    createFolder(`New folder ${childFolders.length + 1}`, { parentId: currentFolder.id });
  };

  const createNewDraft = () => {
    if (!currentFolder) {
      return;
    }

    const newDocumentId = createDocument(currentFolder.id, {
      title: `Untitled draft ${currentDocuments.length + 1}`,
    });
    router.push(`/${newDocumentId}`);
  };

  const createDraftFromText = async () => {
    if (!currentFolder || !importText.trim()) {
      return;
    }

    setBusyTask("fromText");
    setCreateError(null);

    try {
      const result = await runAiTask<OutlineResult>("outline", {
        freeform: importText,
        preferredTone: ["Precise", "Reflective", "Calm"],
      });
      const newDocumentId = createDocument(currentFolder.id, {
        sections: result.sections.map((section) => ({
          id: createId("section"),
          points: section.points.map((point) => ({
            beats: point.beats.map((beat) =>
              createEmptyBeat({
                content: beat.content,
                label: beat.label,
                leadingBreak: beat.leadingBreak,
              }),
            ),
            id: createId("point"),
            label: point.label,
            labelStatus: "fresh" as const,
          })),
          title: section.title,
        })),
        thesis: result.thesis,
        title: result.title,
        tone: result.tone,
      });

      setCreateFromTextOpen(false);
      setCreateMenuOpen(false);
      setImportText("");
      router.push(`/${newDocumentId}`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Draft generation failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const openFolder = useCallback((folderId: string) => {
    setCurrentFolderId(folderId);
  }, []);

  const openDocument = useCallback(
    (documentId: string) => {
      router.push(`/${documentId}`);
    },
    [router],
  );

  const removeDocument = useCallback(
    (documentId: string) => {
      deleteDocument(documentId);
    },
    [deleteDocument],
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragKey(String(event.active.id));
  }, []);

  const clearActiveDrag = useCallback(() => {
    setActiveDragKey(null);
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    clearActiveDrag();

    const activeType = event.active.data.current?.type;
    const targetType = event.over?.data.current?.type;
    const documentId = event.active.data.current?.documentId;
    const activeFolderId = event.active.data.current?.folderId;
    const folderId = event.over?.data.current?.folderId;

    if (targetType !== "folder" || typeof folderId !== "string") {
      return;
    }

    if (activeType === "document" && typeof documentId === "string") {
      moveDocument(documentId, folderId);
      return;
    }

    if (activeType === "folder" && typeof activeFolderId === "string") {
      moveFolder(activeFolderId, folderId);
    }
  }, [clearActiveDrag, moveDocument, moveFolder]);

  if (!hydrated || !rootFolder || !currentFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm uppercase tracking-[0.18em] text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="border-b border-line bg-paper-2">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-10">
          <div className="flex flex-wrap gap-3">
            {parentFolder ? (
              <Button
                className="gap-2"
                onClick={() => setCurrentFolderId(parentFolder.id)}
                type="button"
                variant="soft"
              >
                <ChevronLeft className="size-4" />
                Up
              </Button>
            ) : null}
            <div className="relative" ref={createMenuRef}>
              <Button
                className="gap-2"
                onClick={() => setCreateMenuOpen((open) => !open)}
                type="button"
                variant="ink"
              >
                <Plus className="size-4" />
                New draft
              </Button>
              {createMenuOpen ? (
                <div className="absolute left-0 top-full z-20 mt-2 min-w-48 border border-line bg-paper shadow-[0_12px_40px_rgba(15,23,42,0.08)]">
                  <button
                    className="flex w-full items-center justify-between border-b border-line px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setCreateFromTextOpen(false);
                      createNewDraft();
                    }}
                    type="button"
                  >
                    From scratch
                  </button>
                  <button
                    className="flex w-full items-center justify-between px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                    onClick={() => {
                      setCreateFromTextOpen(true);
                      setCreateMenuOpen(false);
                    }}
                    type="button"
                  >
                    From a text
                  </button>
                </div>
              ) : null}
            </div>
            <Button className="gap-2" onClick={createNewFolder} type="button">
              <FolderOpen className="size-4" />
              New folder
            </Button>
          </div>

          <WorkspaceAuthControls clerkEnabled={serviceStatus.clerk} />
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1500px] px-6 py-8 lg:px-10">
        {createFromTextOpen ? (
          <div className="mb-6 border border-line bg-paper p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">From a text</div>
                <div className="mt-1 text-sm text-muted">
                  Paste rough notes, a transcript, or a loose draft and create a structured document.
                </div>
              </div>
              <Button
                onClick={() => {
                  setCreateFromTextOpen(false);
                  setImportText("");
                  setCreateError(null);
                }}
                type="button"
                variant="ghost"
              >
                Close
              </Button>
            </div>

            <div className="mt-4 space-y-3">
              <Textarea
                className="min-h-40"
                onChange={(event) => setImportText(event.target.value)}
                placeholder="Paste rough notes, a transcript, or a loose draft."
                value={importText}
              />
              {createError ? <div className="text-sm text-muted">{createError}</div> : null}
              <div className="flex gap-2">
                <Button
                  disabled={!importText.trim() || busyTask === "fromText"}
                  onClick={createDraftFromText}
                  type="button"
                  variant="ink"
                >
                  {busyTask === "fromText" ? "Creating..." : "Create draft"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="mb-6 border border-line bg-paper p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">User settings</div>
              <div className="mt-1 text-sm text-muted">Default revision behavior for every document.</div>
            </div>
            <Button
              onClick={() =>
                updateRevisionSettings({
                  autoGenerateSuggestions: !settings.autoGenerateSuggestions,
                })
              }
              type="button"
              variant={settings.autoGenerateSuggestions ? "ink" : "soft"}
            >
              {settings.autoGenerateSuggestions ? "Instant suggestions on" : "Instant suggestions off"}
            </Button>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Options per comment</div>
              <Input
                max={5}
                min={3}
                onChange={(event) =>
                  updateRevisionSettings({
                    optionsPerComment: Number(event.target.value),
                  })
                }
                type="number"
                value={String(settings.optionsPerComment)}
              />
            </div>
          </div>
        </div>

        <DndContext onDragCancel={clearActiveDrag} onDragEnd={handleDragEnd} onDragStart={handleDragStart} sensors={sensors}>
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
                  <FolderRow
                    key={item.id}
                    description={item.description}
                    id={item.id}
                    label={item.label}
                    onOpenFolder={openFolder}
                    updatedLabel={item.updatedLabel}
                  />
                ) : (
                  <DraggableDocumentRow
                    deleteDocumentById={removeDocument}
                    key={item.id}
                    id={item.id}
                    label={item.label}
                    onOpenDocument={openDocument}
                    updatedLabel={item.updatedLabel}
                  />
                ),
              )}

              {explorerItems.length === 0 ? (
                <div className="px-5 py-10 text-sm text-muted">
                  This folder is empty. Create a draft or make a subfolder here.
                </div>
              ) : null}
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {activeDragItem ? <DragPreview item={activeDragItem} /> : null}
          </DragOverlay>
        </DndContext>
      </section>
    </main>
  );
}
