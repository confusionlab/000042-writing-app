"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { UserProfile, useAuth } from "@clerk/nextjs";
import { useAction } from "convex/react";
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
import { ChevronLeft, ChevronRight, Cog, Ellipsis, FileText, FolderOpen, Plus, RotateCcw, Trash2, X } from "lucide-react";

import { api } from "../../../convex/_generated/api";
import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type OutlineMode, type OutlineResult } from "@/lib/ai/schemas";
import {
  createEmptyBeat,
  createEmptyPoint,
  type Folder,
  TRASH_RETENTION_DAYS,
  type WritingDocument,
  WORKSPACE_ROOT_NAME,
} from "@/lib/domain/schema";
import { type AppServiceStatus } from "@/lib/service-status";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { cn, createId, formatTimestamp, normalizeLabelText } from "@/lib/utils";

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
type ExplorerView = "folders" | "trash";
type DraftFromTextModeOption = {
  description: string;
  helper: string;
  id: OutlineMode;
  label: string;
  placeholder: string;
};
type TrashItem =
  | {
      deletedLabel: string;
      id: string;
      kind: "folder";
      label: string;
      retentionLabel: string;
      sublabel?: string;
    }
  | {
      deletedLabel: string;
      id: string;
      kind: "document";
      label: string;
      retentionLabel: string;
      sublabel?: string;
    };

const DRAFT_FROM_TEXT_MODE_OPTIONS: DraftFromTextModeOption[] = [
  {
    description: "Shape raw notes or messy source material into a coherent essay.",
    helper: "AI can write and reshape, but the beat bodies should still read like flowing prose.",
    id: "yap",
    label: "Yap Mode",
    placeholder: "Paste notes, fragments, voice-memo transcript, or an overlong brain dump.",
  },
  {
    description: "Preserve an existing essay and impose structure with minimal rewriting.",
    helper: "AI should mostly organize what is already there and avoid summary-style prose.",
    id: "organize",
    label: "Organize Mode",
    placeholder: "Paste an existing essay or draft you want organized without changing the writing much.",
  },
];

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
                title={hasContent ? "Move folder and everything inside it to trash" : "Move empty folder to trash"}
                type="button"
              >
                {hasContent ? "Move to trash..." : "Move to trash"}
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
                Move to trash
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
});

const TrashRow = memo(function TrashRow({
  deletedLabel,
  id,
  kind,
  label,
  onRestoreDocument,
  onRestoreFolder,
  retentionLabel,
  sublabel,
}: TrashItem & {
  onRestoreDocument: (documentId: string) => void;
  onRestoreFolder: (folderId: string) => void;
}) {
  const handleRestore = useCallback(() => {
    if (kind === "folder") {
      onRestoreFolder(id);
      return;
    }

    onRestoreDocument(id);
  }, [id, kind, onRestoreDocument, onRestoreFolder]);

  return (
    <div className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-paper-2">
      <div className="min-w-0">
        {kind === "folder" ? (
          <FolderRowPreview description={sublabel} label={label} />
        ) : (
          <DocumentRowPreview label={label} />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <div className="text-right text-[11px] uppercase tracking-[0.16em] text-muted">
          <div>{deletedLabel}</div>
          <div className="mt-1 text-[10px] tracking-[0.14em]">{retentionLabel}</div>
        </div>
        <Button className="gap-2" onClick={handleRestore} type="button" variant="soft">
          <RotateCcw className="size-4" />
          Restore
        </Button>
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

function getTrashRetentionLabel(trashedAt: string | undefined) {
  if (!trashedAt) {
    return `${TRASH_RETENTION_DAYS} days left`;
  }

  const remainingMs =
    new Date(trashedAt).getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000 - Date.now();
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  return remainingDays === 0 ? "Expires today" : `${remainingDays} day${remainingDays === 1 ? "" : "s"} left`;
}

function getTrashFolderSublabel(folder: Folder, folders: Folder[], documents: WritingDocument[]) {
  const folderIds = new Set<string>([folder.id]);
  const queue = [folder.id];
  let nestedFolderCount = 0;
  let nestedDocumentCount = 0;

  while (queue.length > 0) {
    const folderId = queue.shift();

    if (!folderId) {
      continue;
    }

    const childFolders = folders.filter((item) => item.parentId === folderId);

    nestedFolderCount += childFolders.length;

    for (const childFolder of childFolders) {
      if (!folderIds.has(childFolder.id)) {
        folderIds.add(childFolder.id);
        queue.push(childFolder.id);
      }
    }
  }

  for (const document of documents) {
    if (folderIds.has(document.folderId)) {
      nestedDocumentCount += 1;
    }
  }

  const parts = [];

  if (nestedFolderCount > 0) {
    parts.push(`${nestedFolderCount} subfolder${nestedFolderCount === 1 ? "" : "s"}`);
  }

  if (nestedDocumentCount > 0) {
    parts.push(`${nestedDocumentCount} document${nestedDocumentCount === 1 ? "" : "s"}`);
  }

  return parts.length > 0 ? parts.join(" and ") : "Empty folder";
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
  const generateOutline = useAction(api.ai.generateOutline);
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
  const restoreDocument = useWorkspaceStore((state) => state.restoreDocument);
  const restoreFolder = useWorkspaceStore((state) => state.restoreFolder);
  const settings = useWorkspaceStore((state) => state.settings);
  const updateRevisionSettings = useWorkspaceStore((state) => state.updateRevisionSettings);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [explorerView, setExplorerView] = useState<ExplorerView>("folders");
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [createFromTextOpen, setCreateFromTextOpen] = useState(false);
  const [createFromTextMode, setCreateFromTextMode] = useState<OutlineMode>("yap");
  const [createFromTextPrompt, setCreateFromTextPrompt] = useState("");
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

  const activeFolders = useMemo(() => folders.filter((folder) => !folder.trashedAt), [folders]);
  const activeDocuments = useMemo(() => documents.filter((document) => !document.trashedAt), [documents]);
  const trashedFolders = useMemo(() => folders.filter((folder) => folder.trashedAt), [folders]);
  const trashedDocuments = useMemo(() => documents.filter((document) => document.trashedAt), [documents]);
  const rootFolder = useMemo(() => findRootFolder(activeFolders), [activeFolders]);
  const foldersById = useMemo(() => new Map(activeFolders.map((folder) => [folder.id, folder])), [activeFolders]);
  const childFolderIdsByParent = useMemo(() => {
    const map = new Map<string, string[]>();

    for (const folder of activeFolders) {
      if (!folder.parentId) {
        continue;
      }

      const childIds = map.get(folder.parentId) ?? [];
      childIds.push(folder.id);
      map.set(folder.parentId, childIds);
    }

    return map;
  }, [activeFolders]);
  const activeFolderId =
    currentFolderId && foldersById.has(currentFolderId) ? currentFolderId : rootFolder?.id ?? null;
  const currentFolder = (activeFolderId ? foldersById.get(activeFolderId) : undefined) ?? rootFolder ?? null;
  const parentFolder =
    currentFolder?.parentId ? foldersById.get(currentFolder.parentId) ?? rootFolder : null;

  const childFolders = useMemo(
    () =>
      activeFolders
        .filter((folder) => folder.parentId === currentFolder?.id)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [activeFolders, currentFolder?.id],
  );
  const currentDocuments = useMemo(
    () =>
      activeDocuments
        .filter((document) => document.folderId === currentFolder?.id)
        .sort((left, right) => left.title.localeCompare(right.title)),
    [activeDocuments, currentFolder?.id],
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
          activeDocuments.some((document) => document.folderId === folder.id),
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
    [activeDocuments, childFolderIdsByParent, childFolders, currentDocuments],
  );
  const trashItems = useMemo<TrashItem[]>(
    () => [
      ...trashedFolders
        .filter((folder) => !folder.parentId || !trashedFolders.some((item) => item.id === folder.parentId))
        .sort((left, right) => (right.trashedAt ?? "").localeCompare(left.trashedAt ?? ""))
        .map((folder) => ({
          deletedLabel: `Deleted ${formatTimestamp(folder.trashedAt ?? folder.updatedAt)}`,
          id: folder.id,
          kind: "folder" as const,
          label: folder.name,
          retentionLabel: getTrashRetentionLabel(folder.trashedAt),
          sublabel: getTrashFolderSublabel(folder, trashedFolders, trashedDocuments),
        })),
      ...trashedDocuments
        .filter((document) => !trashedFolders.some((folder) => folder.id === document.folderId))
        .sort((left, right) => (right.trashedAt ?? "").localeCompare(left.trashedAt ?? ""))
        .map((document) => ({
          deletedLabel: `Deleted ${formatTimestamp(document.trashedAt ?? document.updatedAt)}`,
          id: document.id,
          kind: "document" as const,
          label: document.title,
          retentionLabel: getTrashRetentionLabel(document.trashedAt),
        })),
    ],
    [trashedDocuments, trashedFolders],
  );
  const explorerItemsByKey = useMemo(
    () => new Map(explorerItems.map((item) => [item.key, item])),
    [explorerItems],
  );
  const activeDragItem =
    activeDragKey && explorerItemsByKey.has(activeDragKey) ? explorerItemsByKey.get(activeDragKey) ?? null : null;
  const trashCount = trashItems.length;
  const selectedCreateFromTextMode =
    DRAFT_FROM_TEXT_MODE_OPTIONS.find((option) => option.id === createFromTextMode) ??
    DRAFT_FROM_TEXT_MODE_OPTIONS[0];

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
    router.push(`/documents/${newDocumentId}`);
  };

  const resetCreateFromText = useCallback(() => {
    setCreateFromTextOpen(false);
    setCreateFromTextMode("yap");
    setCreateFromTextPrompt("");
    setImportText("");
    setCreateError(null);
  }, []);

  const openCreateFromText = useCallback(() => {
    setCreateFromTextMode("yap");
    setCreateFromTextPrompt("");
    setImportText("");
    setCreateError(null);
    setCreateFromTextOpen(true);
  }, []);

  const createDraftFromText = async () => {
    if (!currentFolder || !importText.trim()) {
      return;
    }

    setBusyTask("fromText");
    setCreateError(null);

    try {
      const result: OutlineResult = await generateOutline({
        customPrompt: createFromTextPrompt.trim() || undefined,
        freeform: importText,
        mode: createFromTextMode,
        preferredTone: ["Precise", "Reflective", "Calm"],
      });
      const newDocumentId = createDocument(currentFolder.id, {
        sections: result.sections.map((section) => ({
          id: createId("section"),
          points: section.points.map((point) =>
            createEmptyPoint({
              beats: point.beats.map((beat) =>
                createEmptyBeat({
                  content: beat.content,
                  label: normalizeLabelText(beat.label),
                  leadingBreak: beat.leadingBreak,
                }),
              ),
              id: createId("point"),
              label: normalizeLabelText(point.label),
              labelStatus: "fresh" as const,
            }),
          ),
          title: section.title,
        })),
        thesis: result.thesis,
        title: result.title,
        tone: result.tone,
      });

      setCreateMenuOpen(false);
      resetCreateFromText();
      router.push(`/documents/${newDocumentId}`);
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
      router.push(`/documents/${documentId}`);
    },
    [router],
  );

  const removeDocument = useCallback(
    (documentId: string) => {
      deleteDocument(documentId);
    },
    [deleteDocument],
  );

  const restoreDocumentById = useCallback(
    (documentId: string) => {
      restoreDocument(documentId);
    },
    [restoreDocument],
  );

  const restoreFolderById = useCallback(
    (folderId: string) => {
      restoreFolder(folderId);
    },
    [restoreFolder],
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

      for (const document of activeDocuments) {
        if (visited.has(document.folderId)) {
          nestedDocumentCount += 1;
        }
      }

      return {
        nestedDocumentCount,
        nestedFolderCount,
      };
    },
    [activeDocuments, childFolderIdsByParent],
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

  if (!hydrated || !rootFolder || (explorerView === "folders" && !currentFolder)) {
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
        {createFromTextOpen && explorerView === "folders" ? (
          <div className="mb-6 border border-line bg-paper p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">From a text</div>
                <div className="mt-1 text-sm text-muted">
                  Choose whether AI should draft from raw material or mostly preserve an existing essay.
                </div>
              </div>
              <Button
                onClick={resetCreateFromText}
                type="button"
                variant="ghost"
              >
                Close
              </Button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                {DRAFT_FROM_TEXT_MODE_OPTIONS.map((option) => {
                  const active = option.id === createFromTextMode;

                  return (
                    <button
                      className={cn(
                        "border px-4 py-4 text-left transition",
                        active
                          ? "border-ink bg-ink text-paper"
                          : "border-line bg-paper hover:bg-paper-2",
                      )}
                      key={option.id}
                      onClick={() => setCreateFromTextMode(option.id)}
                      type="button"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[11px] uppercase tracking-[0.18em]">
                            {option.label}
                          </div>
                          <div className={cn("mt-2 text-sm", active ? "text-paper/80" : "text-muted")}>
                            {option.description}
                          </div>
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 h-3 w-3 rounded-full border",
                            active ? "border-paper bg-paper" : "border-muted",
                          )}
                        />
                      </div>
                      <div className={cn("mt-4 text-xs leading-5", active ? "text-paper/70" : "text-muted")}>
                        {option.helper}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-2">
                <label className="text-[11px] uppercase tracking-[0.18em] text-muted" htmlFor="draft-from-text-prompt">
                  Add-on Prompt
                </label>
                <Input
                  id="draft-from-text-prompt"
                  onChange={(event) => setCreateFromTextPrompt(event.target.value)}
                  placeholder="Optional: academic essay, personal blog, restrained editorial voice..."
                  value={createFromTextPrompt}
                />
                <div className="text-xs text-muted">
                  Use this to steer style and tone. The generated tone metadata will follow it when possible.
                </div>
              </div>
              <Textarea
                className="min-h-40"
                onChange={(event) => setImportText(event.target.value)}
                placeholder={selectedCreateFromTextMode.placeholder}
                value={importText}
              />
              {createError ? <div className="text-sm text-muted">{createError}</div> : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-2xl text-xs leading-5 text-muted">
                  {createFromTextMode === "yap"
                    ? "Yap Mode writes a fresh structured essay from loose material while keeping the prose flowing naturally."
                    : "Organize Mode tries to keep the original writing intact and mainly adds structure, titles, and compact labels."}
                </div>
                <Button
                  disabled={!importText.trim() || busyTask === "fromText"}
                  onClick={createDraftFromText}
                  type="button"
                  variant="ink"
                >
                  {busyTask === "fromText"
                    ? "Creating..."
                    : createFromTextMode === "yap"
                    ? "Create draft"
                    : "Organize draft"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="gap-2"
              onClick={() => {
                setExplorerView("folders");
                setCreateMenuOpen(false);
              }}
              type="button"
              variant={explorerView === "folders" ? "ink" : "line"}
            >
              <FolderOpen className="size-4" />
              Workspace
            </Button>
            <Button
              className="gap-2"
              onClick={() => {
                setExplorerView("trash");
                setCreateMenuOpen(false);
                setCreateFromTextOpen(false);
              }}
              type="button"
              variant={explorerView === "trash" ? "ink" : "line"}
            >
              <Trash2 className="size-4" />
              Trash
            </Button>
          </div>
          {explorerView === "trash" ? (
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
              Items stay here for {TRASH_RETENTION_DAYS} days before automatic deletion.
            </div>
          ) : (
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
              {trashCount} {trashCount === 1 ? "item" : "items"} in trash
            </div>
          )}
        </div>

        {explorerView === "folders" ? (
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
                            openCreateFromText();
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
        ) : (
          <div className="border border-line bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Trash</div>
                <div className="mt-1 text-sm text-muted">
                  Deleted drafts and folders can be restored until the {TRASH_RETENTION_DAYS}-day window ends.
                </div>
              </div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                {trashItems.length} {trashItems.length === 1 ? "item" : "items"}
              </div>
            </div>
            <div className="divide-y divide-line">
              {trashItems.map((item) => (
                <TrashRow
                  deletedLabel={item.deletedLabel}
                  id={item.id}
                  key={`${item.kind}:${item.id}`}
                  kind={item.kind}
                  label={item.label}
                  onRestoreDocument={restoreDocumentById}
                  onRestoreFolder={restoreFolderById}
                  retentionLabel={item.retentionLabel}
                  sublabel={item.kind === "folder" ? item.sublabel : undefined}
                />
              ))}

              {trashItems.length === 0 ? (
                <div className="px-5 py-10 text-sm text-muted">
                  Trash is empty.
                </div>
              ) : null}
            </div>
          </div>
        )}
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
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Move folder to trash</div>
              <div className="mt-2 text-xl font-medium text-ink">
                Move &ldquo;{pendingFolderDeletion.folderName}&rdquo; and everything inside it to trash?
              </div>
            </div>
            <div className="px-6 py-5 text-sm leading-6 text-muted">
              This will move this folder plus {deletionSummary} into Trash. You can restore it for
              the next {TRASH_RETENTION_DAYS} days.
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-line bg-paper-2 px-6 py-4">
              <Button onClick={handleDeleteModalClose} type="button" variant="line">
                Cancel
              </Button>
              <Button onClick={confirmFolderDeletion} type="button" variant="ink">
                Move to trash
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
