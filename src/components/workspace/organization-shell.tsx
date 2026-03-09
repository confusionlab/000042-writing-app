"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { UserProfile, useAuth } from "@clerk/nextjs";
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
import { ChevronLeft, ChevronRight, Cog, Ellipsis, FileText, FolderOpen, Plus, X } from "lucide-react";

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
      hasContent: boolean;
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

type SettingsTab = "account" | "ai";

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
  deleteFolderById,
  hasContent,
  id,
  label,
  onOpenFolder,
  updatedLabel,
}: {
  description?: string;
  deleteFolderById: (folderId: string, options: { hasContent: boolean; label: string }) => void;
  hasContent: boolean;
  id: string;
  label: string;
  onOpenFolder: (folderId: string) => void;
  updatedLabel: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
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

  const setNodeRef = (node: HTMLDivElement | null) => {
    setDraggableNodeRef(node);
    setDroppableNodeRef(node);
  };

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
    onOpenFolder(id);
  }, [id, onOpenFolder]);

  const handleDelete = useCallback(() => {
    deleteFolderById(id, { hasContent, label });
  }, [deleteFolderById, hasContent, id, label]);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2",
        isDragging && "opacity-35",
        isOver && "bg-sage-soft",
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
      <FolderRowPreview description={description} label={label} />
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
                title={hasContent ? "Delete folder and everything inside it" : "Delete empty folder"}
                type="button"
              >
                {hasContent ? "Delete folder..." : "Delete folder"}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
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

function SettingsTabButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      className={cn(
        "border px-3 py-2 text-[11px] uppercase tracking-[0.18em] transition",
        active
          ? "border-ink bg-ink text-paper"
          : "border-line bg-paper text-muted hover:border-ink hover:text-ink",
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function AiSettingsPanel({
  autoGenerateSuggestions,
  onModeChange,
  onOptionsPerCommentChange,
  optionsPerComment,
}: {
  autoGenerateSuggestions: boolean;
  onModeChange: (value: boolean) => void;
  onOptionsPerCommentChange: (value: number) => void;
  optionsPerComment: number;
}) {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_240px]">
        <div className="space-y-3">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">AI suggestion mode</div>
          <div className="grid gap-3 md:grid-cols-2">
            <button
              className={cn(
                "border px-4 py-4 text-left transition",
                autoGenerateSuggestions
                  ? "border-sage-line bg-sage-soft"
                  : "border-line bg-paper hover:bg-paper-2",
              )}
              onClick={() => onModeChange(true)}
              type="button"
            >
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Instant</div>
              <div className="mt-2 text-sm font-medium text-ink">Generate suggestions as soon as a comment is added.</div>
            </button>
            <button
              className={cn(
                "border px-4 py-4 text-left transition",
                !autoGenerateSuggestions
                  ? "border-sky-line bg-sky-soft"
                  : "border-line bg-paper hover:bg-paper-2",
              )}
              onClick={() => onModeChange(false)}
              type="button"
            >
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Batch</div>
              <div className="mt-2 text-sm font-medium text-ink">Create comments first, then generate suggestions only when requested.</div>
            </button>
          </div>
        </div>

        <div className="border border-line bg-paper-2 p-4">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Number of suggestions</div>
          <div className="mt-2 text-sm text-muted">How many rewrite options AI should return for each comment.</div>
          <Input
            className="mt-4"
            max={5}
            min={3}
            onChange={(event) => onOptionsPerCommentChange(Number(event.target.value))}
            type="number"
            value={String(optionsPerComment)}
          />
        </div>
      </div>
    </div>
  );
}

function AccountSettingsPanel({ clerkEnabled }: { clerkEnabled: boolean }) {
  const { isSignedIn } = useAuth();

  if (!clerkEnabled) {
    return (
      <div className="border border-line bg-paper-2 px-4 py-5 text-sm text-muted">
        Clerk is not configured for this environment yet.
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="border border-line bg-paper-2 px-4 py-5">
        <div className="text-sm text-muted">Sign in to manage your ConFusion Lab account.</div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/sign-in">
            <Button type="button" variant="ink">
              Sign in
            </Button>
          </Link>
          <Link href="/sign-up">
            <Button type="button" variant="line">
              Create account
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden border border-line bg-paper">
      <UserProfile
        appearance={{
          elements: {
            card: "shadow-none",
            navbar: "border-r border-line bg-paper-2",
            pageScrollBox: "bg-paper",
            rootBox: "w-full",
          },
          variables: {
            colorBackground: "#f5efe7",
            colorPrimary: "#241f1b",
            colorText: "#241f1b",
          },
        }}
        routing="hash"
      />
    </div>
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
  const deleteFolder = useWorkspaceStore((state) => state.deleteFolder);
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
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>("ai");
  const [pendingFolderDeletion, setPendingFolderDeletion] = useState<{
    folderId: string;
    folderName: string;
    nestedDocumentCount: number;
    nestedFolderCount: number;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const settingsTabs = useMemo<SettingsTab[]>(
    () => (serviceStatus.clerk ? ["ai", "account"] : ["ai"]),
    [serviceStatus.clerk],
  );

  useEffect(() => {
    if (!settingsTabs.includes(activeSettingsTab)) {
      setActiveSettingsTab(settingsTabs[0] ?? "ai");
    }
  }, [activeSettingsTab, settingsTabs]);

  useEffect(() => {
    if (!pendingFolderDeletion) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPendingFolderDeletion(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [pendingFolderDeletion]);

  useEffect(() => {
    if (!settingsOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSettingsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [settingsOpen]);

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
  const childFolderIdsByParent = useMemo(() => {
    const map = new Map<string, string[]>();

    for (const folder of folders) {
      if (!folder.parentId) {
        continue;
      }

      const childIds = map.get(folder.parentId) ?? [];
      childIds.push(folder.id);
      map.set(folder.parentId, childIds);
    }

    return map;
  }, [folders]);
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
        hasContent:
          (childFolderIdsByParent.get(folder.id)?.length ?? 0) > 0 ||
          documents.some((document) => document.folderId === folder.id),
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
    [childFolderIdsByParent, childFolders, currentDocuments, documents],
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

  const getFolderDeletionImpact = useCallback(
    (folderId: string) => {
      const visited = new Set<string>();
      const queue = [folderId];
      let nestedFolderCount = 0;

      while (queue.length > 0) {
        const currentId = queue.shift();

        if (!currentId || visited.has(currentId)) {
          continue;
        }

        visited.add(currentId);

        const childIds = childFolderIdsByParent.get(currentId) ?? [];
        nestedFolderCount += childIds.length;
        queue.push(...childIds);
      }

      let nestedDocumentCount = 0;

      for (const document of documents) {
        if (visited.has(document.folderId)) {
          nestedDocumentCount += 1;
        }
      }

      return {
        nestedDocumentCount,
        nestedFolderCount,
      };
    },
    [childFolderIdsByParent, documents],
  );

  const removeFolder = useCallback(
    (folderId: string, options: { hasContent: boolean; label: string }) => {
      if (!options.hasContent) {
        deleteFolder(folderId);
        return;
      }

      const impact = getFolderDeletionImpact(folderId);

      setPendingFolderDeletion({
        folderId,
        folderName: options.label,
        nestedDocumentCount: impact.nestedDocumentCount,
        nestedFolderCount: impact.nestedFolderCount,
      });
    },
    [deleteFolder, getFolderDeletionImpact],
  );

  const confirmFolderDeletion = useCallback(() => {
    if (!pendingFolderDeletion) {
      return;
    }

    deleteFolder(pendingFolderDeletion.folderId);
    setPendingFolderDeletion(null);
  }, [deleteFolder, pendingFolderDeletion]);

  const deletionSummary = useMemo(() => {
    if (!pendingFolderDeletion) {
      return null;
    }

    const parts = [];

    if (pendingFolderDeletion.nestedFolderCount > 0) {
      parts.push(
        `${pendingFolderDeletion.nestedFolderCount} subfolder${pendingFolderDeletion.nestedFolderCount === 1 ? "" : "s"}`,
      );
    }

    if (pendingFolderDeletion.nestedDocumentCount > 0) {
      parts.push(
        `${pendingFolderDeletion.nestedDocumentCount} document${pendingFolderDeletion.nestedDocumentCount === 1 ? "" : "s"}`,
      );
    }

    if (!parts.length) {
      return "items inside it";
    }

    return parts.join(" and ");
  }, [pendingFolderDeletion]);

  const handleDeleteModalClose = useCallback(() => {
    setPendingFolderDeletion(null);
  }, []);

  const handleDeleteModalBackdrop = useCallback(() => {
    setPendingFolderDeletion(null);
  }, []);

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
          <button
            className="inline-flex size-10 items-center justify-center border border-line bg-paper text-muted transition hover:border-ink hover:text-ink"
            onClick={() => setSettingsOpen(true)}
            type="button"
          >
            <Cog className="size-4" />
          </button>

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

        <DndContext onDragCancel={clearActiveDrag} onDragEnd={handleDragEnd} onDragStart={handleDragStart} sensors={sensors}>
          <div className="border border-line bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
              <div className="flex flex-wrap items-center gap-3">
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
                  <button
                    className="inline-flex size-10 items-center justify-center border border-line bg-paper text-ink transition hover:bg-paper-2"
                    onClick={() => setCreateMenuOpen((open) => !open)}
                    type="button"
                  >
                    <Plus className="size-4" />
                  </button>
                  {createMenuOpen ? (
                    <div className="absolute left-0 top-full z-20 mt-2 min-w-56 border border-line bg-paper shadow-[0_12px_40px_rgba(15,23,42,0.08)]">
                      <button
                        className="flex w-full items-center justify-between border-b border-line px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                        onClick={() => {
                          setCreateMenuOpen(false);
                          setCreateFromTextOpen(false);
                          createNewDraft();
                        }}
                        type="button"
                      >
                        New draft
                      </button>
                      <button
                        className="flex w-full items-center justify-between border-b border-line px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                        onClick={() => {
                          setCreateFromTextOpen(true);
                          setCreateMenuOpen(false);
                        }}
                        type="button"
                      >
                        Draft from text
                      </button>
                      <button
                        className="flex w-full items-center justify-between px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink hover:bg-paper-2"
                        onClick={() => {
                          setCreateMenuOpen(false);
                          createNewFolder();
                        }}
                        type="button"
                      >
                        New folder
                      </button>
                    </div>
                  ) : null}
                </div>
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
              </div>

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
                    deleteFolderById={removeFolder}
                    hasContent={item.hasContent}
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

      {settingsOpen ? (
        <div className="fixed inset-0 z-50 bg-paper">
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-line bg-paper-2 px-6 py-5 lg:px-10">
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Settings</div>
                <div className="mt-1 text-sm text-muted">
                  Manage your account and default AI revision behavior.
                </div>
              </div>
              <button
                className="inline-flex size-10 items-center justify-center border border-line bg-paper text-muted transition hover:border-ink hover:text-ink"
                onClick={() => setSettingsOpen(false)}
                type="button"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 lg:grid-cols-[280px_minmax(0,1fr)]">
              <aside className="border-b border-line bg-paper-2 p-6 lg:border-b-0 lg:border-r lg:p-8">
                <div className="flex flex-wrap gap-2 lg:flex-col">
                  <SettingsTabButton active={activeSettingsTab === "ai"} onClick={() => setActiveSettingsTab("ai")}>
                    AI
                  </SettingsTabButton>
                  {serviceStatus.clerk ? (
                    <SettingsTabButton
                      active={activeSettingsTab === "account"}
                      onClick={() => setActiveSettingsTab("account")}
                    >
                      ConFusion Lab Account
                    </SettingsTabButton>
                  ) : null}
                </div>
              </aside>

              <div className="min-h-0 overflow-y-auto px-6 py-6 lg:px-10 lg:py-8">
                {activeSettingsTab === "ai" ? (
                  <AiSettingsPanel
                    autoGenerateSuggestions={settings.autoGenerateSuggestions}
                    onModeChange={(autoGenerateSuggestions) =>
                      updateRevisionSettings({
                        autoGenerateSuggestions,
                      })
                    }
                    onOptionsPerCommentChange={(optionsPerComment) =>
                      updateRevisionSettings({
                        optionsPerComment,
                      })
                    }
                    optionsPerComment={settings.optionsPerComment}
                  />
                ) : (
                  <AccountSettingsPanel clerkEnabled={serviceStatus.clerk} />
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {pendingFolderDeletion ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 px-4"
          onClick={handleDeleteModalBackdrop}
        >
          <div
            className="w-full max-w-lg border border-line bg-paper shadow-[0_24px_80px_rgba(15,23,42,0.2)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-line bg-paper-2 px-6 py-5">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Delete folder</div>
              <div className="mt-2 text-xl font-medium text-ink">
                Delete &ldquo;{pendingFolderDeletion.folderName}&rdquo; and everything inside it?
              </div>
            </div>
            <div className="px-6 py-5 text-sm leading-6 text-muted">
              This will permanently remove this folder plus {deletionSummary}. This action cannot
              be undone.
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-line bg-paper-2 px-6 py-4">
              <Button onClick={handleDeleteModalClose} type="button" variant="line">
                Cancel
              </Button>
              <Button onClick={confirmFolderDeletion} type="button" variant="ink">
                Confirm
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
