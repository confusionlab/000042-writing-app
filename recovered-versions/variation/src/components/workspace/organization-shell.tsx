"use client";

import { forwardRef, memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { UserProfile, useAuth } from "@clerk/nextjs";
import { useAction } from "convex/react";
import {
  pointerWithin,
  DndContext,
  DragOverlay,
  type Modifier,
  PointerSensor,
  type DragStartEvent,
  type DragEndEvent,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ArrowLeft, Check, ChevronRight, Cog, Ellipsis, FolderOpen, Plus, RotateCcw, SquareCheck, Trash2, X } from "lucide-react";

import { api } from "../../../convex/_generated/api";
import { WorkspaceAuthControls } from "@/components/workspace/auth-controls";
import { AnimatedMenu, MenuItemButton } from "@/components/ui/animated-menu";
import { Button } from "@/components/ui/button";
import { EditableField } from "@/components/ui/editable-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type OutlineMode, type OutlineResult } from "@/lib/ai/schemas";
import {
  createEmptyBeat,
  createEmptyPoint,
  createEmptySection,
  type Folder,
  TRASH_RETENTION_DAYS,
  type WritingDocument,
  WORKSPACE_ROOT_NAME,
} from "@/lib/domain/schema";
import { type AppServiceStatus } from "@/lib/service-status";
import { isEditableElement } from "@/lib/workspace/history-targets";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { cn, createId, formatTimestamp, normalizeLabelText } from "@/lib/utils";

type OrganizationShellProps = {
  serviceStatus: AppServiceStatus;
};

type SelectionInteraction = {
  append: boolean;
  range: boolean;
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

type DraftFromTextModeOption = {
  description: string;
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

type IconButtonProps = {
  active?: boolean;
  ariaLabel: string;
  children: ReactNode;
  className?: string;
  onClick: () => void;
  suppressHover?: boolean;
};

type InlineRenameFieldProps = {
  ariaLabel: string;
  className?: string;
  onCancel: () => void;
  onChange: (value: string) => void;
  onCommit: () => void;
  value: string;
};

type FolderDropTargetProps = {
  children: (state: { isOver: boolean; setNodeRef: (node: HTMLElement | null) => void }) => ReactNode;
  folderId: string;
  id: string;
};

type ContextMenuPosition = {
  x: number;
  y: number;
};

const DRAFT_FROM_TEXT_MODE_OPTIONS: DraftFromTextModeOption[] = [
  {
    description: "Writes a fresh structured essay from loose material while keeping the prose flowing naturally.",
    id: "yap",
    label: "Yap Mode",
    placeholder: "Paste notes, fragments, voice-memo transcript, or an overlong brain dump.",
  },
  {
    description: "Keeps the original writing intact and mainly adds structure, titles, and compact labels.",
    id: "organize",
    label: "Organize Mode",
    placeholder: "Paste an existing essay or draft you want organized without changing the writing much.",
  },
];

function SelectionCheckbox({ checked }: { checked: boolean }) {
  return (
    <div
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center border transition",
        checked ? "border-ink bg-ink text-paper" : "border-line bg-paper",
      )}
    >
      {checked ? <Check className="size-3" /> : null}
    </div>
  );
}

const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { active = false, ariaLabel, children, className, onClick, suppressHover = false },
  ref,
) {
  return (
    <button
      aria-label={ariaLabel}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-sm bg-transparent transition focus-visible:outline-none",
        active
          ? "bg-[rgba(36,31,27,0.12)] text-ink"
          : suppressHover
            ? "text-muted"
            : "text-muted hover:bg-[rgba(36,31,27,0.08)] hover:text-ink focus-visible:bg-[rgba(36,31,27,0.08)] focus-visible:text-ink",
        className,
      )}
      onClick={onClick}
      ref={ref}
      type="button"
    >
      {children}
    </button>
  );
});

function InlineRenameField({
  ariaLabel,
  className,
  onCancel,
  onChange,
  onCommit,
  value,
}: InlineRenameFieldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const target = containerRef.current?.querySelector<HTMLElement>("[contenteditable='true']");

    if (!target) {
      return;
    }

    const selection = window.getSelection();

    if (!selection) {
      return;
    }

    const range = document.createRange();
    range.selectNodeContents(target);
    selection.removeAllRanges();
    selection.addRange(range);
  }, []);

  return (
    <div ref={containerRef} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      <EditableField
        aria-label={ariaLabel}
        autoFocus
        baseClassName={cn("w-full outline-none", className)}
        onBlur={onCommit}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit();
            return;
          }

          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        spellCheck={false}
        value={value}
      />
    </div>
  );
}

function FolderDropTarget({ children, folderId, id }: FolderDropTargetProps) {
  const { isOver, setNodeRef } = useDroppable({
    data: {
      folderId,
      type: "folder",
    },
    id,
  });

  return <>{children({ isOver, setNodeRef })}</>;
}

function FolderRowPreview({
  description,
  isSelected = false,
  label,
  selectionMode = false,
}: {
  description?: string;
  isSelected?: boolean;
  label: ReactNode;
  selectionMode?: boolean;
}) {
  return (
    <>
      <div className="min-w-0 flex items-center gap-3">
        {selectionMode ? <SelectionCheckbox checked={isSelected} /> : null}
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
  dragSelectionKeys,
  hasContent,
  id,
  isRenaming,
  isSelected,
  label,
  onActivateFolder,
  onRenameCancel,
  onRenameChange,
  onRenameCommit,
  onRenameStart,
  onSelectItem,
  selectionMode,
  suppressHover,
  suppressDrop,
  suppressOpacity,
  renameValue,
  updatedLabel,
}: {
  description?: string;
  deleteFolderById: (folderId: string, options: { hasContent: boolean; label: string }) => void;
  dragSelectionKeys: string[];
  hasContent: boolean;
  id: string;
  isRenaming: boolean;
  isSelected: boolean;
  label: string;
  onActivateFolder: (folderId: string) => void;
  onRenameCancel: () => void;
  onRenameChange: (value: string) => void;
  onRenameCommit: () => void;
  onRenameStart: (itemKey: string, label: string) => void;
  onSelectItem: (itemKey: string, interaction: SelectionInteraction) => void;
  selectionMode: boolean;
  suppressHover: boolean;
  suppressDrop: boolean;
  suppressOpacity: boolean;
  renameValue: string;
  updatedLabel: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const dropDisabled = suppressDrop || (selectionMode && isSelected);
  const { attributes, isDragging, listeners, setNodeRef: setDraggableNodeRef } = useDraggable({
    data: {
      folderId: id,
      itemKey: `folder:${id}`,
      selectedKeys: dragSelectionKeys,
      type: "folder",
    },
    id: `folder:${id}`,
  });
  const { isOver, setNodeRef: setDroppableNodeRef } = useDroppable({
    data: {
      folderId: id,
      type: "folder",
    },
    disabled: dropDisabled,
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
    onActivateFolder(id);
  }, [id, onActivateFolder]);

  const handleDelete = useCallback(() => {
    deleteFolderById(id, { hasContent, label });
  }, [deleteFolderById, hasContent, id, label]);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-full cursor-pointer select-none items-center justify-between gap-4 px-5 py-4 text-left outline-none transition focus-visible:outline-none active:cursor-grabbing",
        !suppressHover && "hover:bg-paper-2",
        (isDragging || suppressOpacity) && "opacity-35",
        isOver && "bg-primary-soft",
      )}
      onClick={(event) => {
        event.stopPropagation();

        if (selectionMode || event.shiftKey) {
          onSelectItem(`folder:${id}`, {
            append: event.metaKey || event.ctrlKey,
            range: event.shiftKey,
          });
          return;
        }

        if (isRenaming) {
          return;
        }

        handleOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        if ((selectionMode || event.shiftKey) && event.key === " ") {
          event.preventDefault();
          onSelectItem(`folder:${id}`, {
            append: event.metaKey || event.ctrlKey,
            range: event.shiftKey,
          });
          return;
        }

        if (event.key === "Enter") {
          event.preventDefault();
          if (isRenaming) {
            return;
          }
          handleOpen();
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuPosition({ x: event.clientX, y: event.clientY });
        setMenuOpen(true);
      }}
      {...listeners}
      {...attributes}
    >
      <FolderRowPreview
        description={description}
        isSelected={isSelected}
        label={
          isRenaming ? (
            <InlineRenameField
              ariaLabel="Rename folder"
              className="font-medium"
              onCancel={onRenameCancel}
              onChange={onRenameChange}
              onCommit={onRenameCommit}
              value={renameValue}
            />
          ) : (
            label
          )
        }
        selectionMode={selectionMode}
      />
      <div className="flex shrink-0 items-center gap-3">
        <div className="text-[11px] text-muted">
          {updatedLabel}
        </div>
        <div className="relative" ref={menuRef}>
          <button
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-sm bg-transparent text-muted transition focus-visible:outline-none",
              !suppressHover && "hover:bg-[rgba(36,31,27,0.08)] hover:text-ink focus-visible:bg-[rgba(36,31,27,0.08)] focus-visible:text-ink",
            )}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenuPosition(null);
              setMenuOpen((open) => !open);
            }}
            type="button"
          >
            <Ellipsis className="size-4" />
          </button>
          <div
            className={cn(
              "z-20 min-w-40",
              menuPosition ? "fixed" : "absolute right-0 top-full mt-2",
            )}
            style={menuPosition ? { left: menuPosition.x, top: menuPosition.y } : undefined}
          >
            <AnimatedMenu open={menuOpen}>
              <div className="divide-y divide-line">
                <MenuItemButton
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenuPosition(null);
                    setMenuOpen(false);
                    onRenameStart(`folder:${id}`, label);
                  }}
                >
                  Rename
                </MenuItemButton>
                <MenuItemButton
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenuPosition(null);
                    setMenuOpen(false);
                    handleDelete();
                  }}
                  title={hasContent ? "Move folder and everything inside it to trash" : "Move empty folder to trash"}
                >
                  Move to trash
                </MenuItemButton>
              </div>
            </AnimatedMenu>
          </div>
        </div>
      </div>
    </div>
  );
});

function DocumentRowPreview({
  isSelected = false,
  label,
  selectionMode = false,
}: {
  isSelected?: boolean;
  label: ReactNode;
  selectionMode?: boolean;
}) {
  return (
    <div className="min-w-0 flex items-center gap-3">
      {selectionMode ? <SelectionCheckbox checked={isSelected} /> : null}
      <div className="truncate font-medium">{label}</div>
    </div>
  );
}

const DraggableDocumentRow = memo(function DraggableDocumentRow({
  deleteDocumentById,
  dragSelectionKeys,
  id,
  isRenaming,
  isSelected,
  label,
  onActivateDocument,
  onRenameCancel,
  onRenameChange,
  onRenameCommit,
  onRenameStart,
  onSelectItem,
  selectionMode,
  suppressHover,
  suppressOpacity,
  renameValue,
  updatedLabel,
}: {
  deleteDocumentById: (documentId: string) => void;
  dragSelectionKeys: string[];
  id: string;
  isRenaming: boolean;
  isSelected: boolean;
  label: string;
  onActivateDocument: (documentId: string) => void;
  onRenameCancel: () => void;
  onRenameChange: (value: string) => void;
  onRenameCommit: () => void;
  onRenameStart: (itemKey: string, label: string) => void;
  onSelectItem: (itemKey: string, interaction: SelectionInteraction) => void;
  selectionMode: boolean;
  suppressHover: boolean;
  suppressOpacity: boolean;
  renameValue: string;
  updatedLabel: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<ContextMenuPosition | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    data: {
      documentId: id,
      itemKey: `document:${id}`,
      selectedKeys: dragSelectionKeys,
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
    onActivateDocument(id);
  }, [id, onActivateDocument]);

  const handleDelete = useCallback(() => {
    deleteDocumentById(id);
  }, [deleteDocumentById, id]);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-full cursor-pointer select-none items-center justify-between gap-4 px-5 py-4 text-left outline-none transition focus-visible:outline-none active:cursor-grabbing",
        !suppressHover && "hover:bg-paper-2",
        (isDragging || suppressOpacity) && "opacity-35",
      )}
      onClick={(event) => {
        event.stopPropagation();

        if (selectionMode || event.shiftKey) {
          onSelectItem(`document:${id}`, {
            append: event.metaKey || event.ctrlKey,
            range: event.shiftKey,
          });
          return;
        }

        if (isRenaming) {
          return;
        }

        handleOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        if ((selectionMode || event.shiftKey) && event.key === " ") {
          event.preventDefault();
          onSelectItem(`document:${id}`, {
            append: event.metaKey || event.ctrlKey,
            range: event.shiftKey,
          });
          return;
        }

        if (event.key === "Enter") {
          event.preventDefault();
          if (isRenaming) {
            return;
          }
          handleOpen();
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuPosition({ x: event.clientX, y: event.clientY });
        setMenuOpen(true);
      }}
      {...listeners}
      {...attributes}
    >
      <DocumentRowPreview
        isSelected={isSelected}
        label={
          isRenaming ? (
            <InlineRenameField
              ariaLabel="Rename document"
              className="font-medium"
              onCancel={onRenameCancel}
              onChange={onRenameChange}
              onCommit={onRenameCommit}
              value={renameValue}
            />
          ) : (
            label
          )
        }
        selectionMode={selectionMode}
      />
      <div className="flex shrink-0 items-center gap-3">
        <div className="text-[11px] text-muted">
          {updatedLabel}
        </div>
        <div className="relative" ref={menuRef}>
          <button
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-sm bg-transparent text-muted transition focus-visible:outline-none",
              !suppressHover && "hover:bg-[rgba(36,31,27,0.08)] hover:text-ink focus-visible:bg-[rgba(36,31,27,0.08)] focus-visible:text-ink",
            )}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenuPosition(null);
              setMenuOpen((open) => !open);
            }}
            type="button"
          >
            <Ellipsis className="size-4" />
          </button>
          <div
            className={cn(
              "z-20 min-w-40",
              menuPosition ? "fixed" : "absolute right-0 top-full mt-2",
            )}
            style={menuPosition ? { left: menuPosition.x, top: menuPosition.y } : undefined}
          >
            <AnimatedMenu open={menuOpen}>
              <div className="divide-y divide-line">
                <MenuItemButton
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenuPosition(null);
                    setMenuOpen(false);
                    onRenameStart(`document:${id}`, label);
                  }}
                >
                  Rename
                </MenuItemButton>
                <MenuItemButton
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenuPosition(null);
                    setMenuOpen(false);
                    handleDelete();
                  }}
                >
                  Move to trash
                </MenuItemButton>
              </div>
            </AnimatedMenu>
          </div>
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
    <div className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
      <div className="min-w-0">
        {kind === "folder" ? (
          <FolderRowPreview description={sublabel} label={label} />
        ) : (
          <DocumentRowPreview label={label} />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <div className="text-right text-[11px] text-muted">
          <div>{deletedLabel}</div>
          <div className="mt-1 text-[10px]">{retentionLabel}</div>
        </div>
        <Button className="gap-2" onClick={handleRestore} type="button" variant="soft">
          <RotateCcw className="size-4" />
          Restore
        </Button>
      </div>
    </div>
  );
});

function DragPreview({ items }: { items: ExplorerItem[] }) {
  if (items.length === 1) {
    const [item] = items;

    if (!item) {
      return null;
    }

    return (
      <div className="inline-flex w-fit max-w-[520px] items-center gap-4 border border-line bg-paper px-5 py-4 opacity-50 shadow-[0_18px_50px_rgba(15,23,42,0.14)]">
        {item.kind === "folder" ? (
          <FolderRowPreview description={item.description} label={item.label} />
        ) : (
          <DocumentRowPreview label={item.label} />
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex w-fit max-w-[520px] flex-col border border-line bg-paper px-5 py-4 opacity-50 shadow-[0_18px_50px_rgba(15,23,42,0.14)]">
      <div className="text-lg font-medium text-ink">{items.length} items</div>
      <div className="mt-4 space-y-2">
        {items.slice(0, 3).map((item) => (
          <div className="flex items-center gap-3 text-sm text-muted" key={item.key}>
            {item.kind === "folder" ? <FolderOpen className="size-4 shrink-0" /> : null}
            <span className="truncate">{item.label}</span>
          </div>
        ))}
        {items.length > 3 ? (
          <div className="pt-1 text-xs text-muted">
            + {items.length - 3} more
          </div>
        ) : null}
      </div>
    </div>
  );
}

function getSelectionRange(orderedKeys: string[], fromKey: string, toKey: string) {
  const startIndex = orderedKeys.indexOf(fromKey);
  const endIndex = orderedKeys.indexOf(toKey);

  if (startIndex < 0 || endIndex < 0) {
    return [toKey];
  }

  const [rangeStart, rangeEnd] = startIndex <= endIndex ? [startIndex, endIndex] : [endIndex, startIndex];

  return orderedKeys.slice(rangeStart, rangeEnd + 1);
}

function getEventClientCoordinates(event: Event | null): { x: number; y: number } | null {
  if (!event) {
    return null;
  }

  if (typeof TouchEvent !== "undefined" && event instanceof TouchEvent) {
    const touch = event.touches[0] ?? event.changedTouches[0];

    if (!touch) {
      return null;
    }

    return { x: touch.clientX, y: touch.clientY };
  }

  if ("clientX" in event && "clientY" in event) {
    return { x: Number(event.clientX), y: Number(event.clientY) };
  }

  return null;
}

const todayTimeFormatter = new Intl.DateTimeFormat("en", {
  hour: "numeric",
  minute: "2-digit",
});

const dateOnlyFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatExplorerTimestamp(value: string) {
  const date = new Date(value);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  return isToday ? todayTimeFormatter.format(date) : dateOnlyFormatter.format(date);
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
  const renameFolder = useWorkspaceStore((state) => state.renameFolder);
  const updateDocumentTitle = useWorkspaceStore((state) => state.updateDocumentTitle);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [createFromTextOpen, setCreateFromTextOpen] = useState(false);
  const [createFromTextMode, setCreateFromTextMode] = useState<OutlineMode>("yap");
  const [createFromTextPrompt, setCreateFromTextPrompt] = useState("");
  const [importText, setImportText] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<"fromText" | null>(null);
  const [activeDragKeys, setActiveDragKeys] = useState<string[]>([]);
  const [pendingTrashConfirmation, setPendingTrashConfirmation] = useState<{
    documentIds: string[];
    folderIds: string[];
    heading: string;
  } | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>([]);
  const [selectionAnchorKey, setSelectionAnchorKey] = useState<string | null>(null);
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null);
  const [editingItemValue, setEditingItemValue] = useState("");
  const [isEditingCurrentFolderName, setIsEditingCurrentFolderName] = useState(false);
  const [currentFolderNameDraft, setCurrentFolderNameDraft] = useState("");
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const explorerListRef = useRef<HTMLDivElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!settingsMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!settingsMenuRef.current?.contains(event.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [settingsMenuOpen]);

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

    return path.filter((folder) => folder.id !== rootFolder.id && folder.id !== currentFolder.id);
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
        updatedLabel: formatExplorerTimestamp(folder.updatedAt),
      })),
      ...currentDocuments.map((document) => ({
        id: document.id,
        key: `document:${document.id}`,
        kind: "document" as const,
        label: document.title,
        updatedLabel: formatExplorerTimestamp(document.updatedAt),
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
  const selectedItemKeySet = useMemo(() => new Set(selectedItemKeys), [selectedItemKeys]);
  const activeDragKeySet = useMemo(() => new Set(activeDragKeys), [activeDragKeys]);
  const activeDragItems = useMemo(
    () => activeDragKeys.map((key) => explorerItemsByKey.get(key)).filter((item): item is ExplorerItem => Boolean(item)),
    [activeDragKeys, explorerItemsByKey],
  );
  const isDragActive = activeDragKeys.length > 0;
  const dragOverlayModifiers = useMemo<Modifier[]>(
    () => [
      ({ activeNodeRect, activatorEvent, transform }) => {
        const coordinates = getEventClientCoordinates(activatorEvent);

        if (!activeNodeRect || !coordinates) {
          return transform;
        }

        return {
          ...transform,
          x: transform.x + coordinates.x - activeNodeRect.left,
          y: transform.y + coordinates.y - activeNodeRect.top,
        };
      },
    ],
    [],
  );
  const selectedCreateFromTextMode =
    DRAFT_FROM_TEXT_MODE_OPTIONS.find((option) => option.id === createFromTextMode) ??
    DRAFT_FROM_TEXT_MODE_OPTIONS[0];
  const currentFolderName = currentFolder?.id === rootFolder?.id ? "Home" : currentFolder?.name ?? "Home";

  useEffect(() => {
    setSelectedItemKeys((currentKeys) => currentKeys.filter((key) => explorerItemsByKey.has(key)));
    setSelectionAnchorKey((currentKey) => (currentKey && explorerItemsByKey.has(currentKey) ? currentKey : null));
  }, [explorerItemsByKey]);

  useEffect(() => {
    if (editingItemKey && !explorerItemsByKey.has(editingItemKey)) {
      setEditingItemKey(null);
      setEditingItemValue("");
    }
  }, [editingItemKey, explorerItemsByKey]);

  useEffect(() => {
    if (!currentFolder || currentFolder.id === rootFolder?.id) {
      setIsEditingCurrentFolderName(false);
      setCurrentFolderNameDraft("");
    }
  }, [currentFolder, rootFolder?.id]);

  const createNewFolder = () => {
    if (!currentFolder) {
      return;
    }

    const newFolderId = createFolder(`New folder ${childFolders.length + 1}`, { parentId: currentFolder.id });
    setEditingItemKey(`folder:${newFolderId}`);
    setEditingItemValue(`New folder ${childFolders.length + 1}`);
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

  useEffect(() => {
    if (!settingsMenuOpen && !accountOpen && !pendingTrashConfirmation && !createFromTextOpen && !trashOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      if (pendingTrashConfirmation) {
        setPendingTrashConfirmation(null);
        return;
      }

      if (createFromTextOpen) {
        resetCreateFromText();
        return;
      }

      if (trashOpen) {
        setTrashOpen(false);
        return;
      }

      if (accountOpen) {
        setAccountOpen(false);
        return;
      }

      if (settingsMenuOpen) {
        setSettingsMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountOpen, createFromTextOpen, pendingTrashConfirmation, resetCreateFromText, settingsMenuOpen, trashOpen]);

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
        sections: result.sections.map((section) =>
          createEmptySection({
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
          }),
        ),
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
    setSelectedItemKeys([]);
    setSelectionAnchorKey(null);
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

  const removeFolder = useCallback(
    (folderId: string, options: { hasContent: boolean; label: string }) => {
      if (!options.hasContent) {
        deleteFolder(folderId);
        return;
      }

      setPendingTrashConfirmation({
        documentIds: [],
        folderIds: [folderId],
        heading: `Move “${options.label}” and everything inside it to trash?`,
      });
    },
    [deleteFolder],
  );

  const confirmTrashConfirmation = useCallback(() => {
    if (!pendingTrashConfirmation) {
      return;
    }

    pendingTrashConfirmation.documentIds.forEach((documentId) => {
      deleteDocument(documentId);
    });
    pendingTrashConfirmation.folderIds.forEach((folderId) => {
      deleteFolder(folderId);
    });
    setPendingTrashConfirmation(null);
    setSelectedItemKeys([]);
    setSelectionAnchorKey(null);
  }, [deleteDocument, deleteFolder, pendingTrashConfirmation]);

  const handleDeleteModalClose = useCallback(() => {
    setPendingTrashConfirmation(null);
  }, []);

  const handleDeleteModalBackdrop = useCallback(() => {
    setPendingTrashConfirmation(null);
  }, []);

  const handleSelectionModeToggle = useCallback(() => {
    setSelectionMode((currentValue) => {
      if (currentValue) {
        setSelectedItemKeys([]);
        setSelectionAnchorKey(null);
      }

      return !currentValue;
    });
  }, []);

  const moveSelectionToTrash = useCallback(() => {
    if (selectedItemKeys.length === 0) {
      return;
    }

    const documentIds = selectedItemKeys
      .filter((itemKey) => itemKey.startsWith("document:"))
      .map((itemKey) => itemKey.slice("document:".length));
    const folderIds = selectedItemKeys
      .filter((itemKey) => itemKey.startsWith("folder:"))
      .map((itemKey) => itemKey.slice("folder:".length));

    setPendingTrashConfirmation({
      documentIds,
      folderIds,
      heading: "Move selected items to trash?",
    });
  }, [selectedItemKeys]);

  useEffect(() => {
    if (!selectionMode || selectedItemKeys.length === 0) {
      return;
    }

    const handleDeleteKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }

      if (event.key !== "Backspace" && event.key !== "Delete") {
        return;
      }

      const target = event.target;

      if (target instanceof HTMLElement && isEditableElement(target)) {
        return;
      }

      event.preventDefault();
      moveSelectionToTrash();
    };

    window.addEventListener("keydown", handleDeleteKey);

    return () => {
      window.removeEventListener("keydown", handleDeleteKey);
    };
  }, [moveSelectionToTrash, selectedItemKeys.length, selectionMode]);

  useEffect(() => {
    if (!selectionMode) {
      return;
    }

    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      const target = event.target;

      if (target instanceof HTMLElement && isEditableElement(target)) {
        return;
      }

      setSelectionMode(false);
      setSelectedItemKeys([]);
      setSelectionAnchorKey(null);
    };

    window.addEventListener("keydown", handleEscapeKey);

    return () => {
      window.removeEventListener("keydown", handleEscapeKey);
    };
  }, [selectionMode]);

  useEffect(() => {
    if (!selectionMode) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (explorerListRef.current?.contains(event.target as Node)) {
        return;
      }

      setSelectionMode(false);
      setSelectedItemKeys([]);
      setSelectionAnchorKey(null);
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [selectionMode]);

  const startRenameItem = useCallback((itemKey: string, value: string) => {
    setEditingItemKey(itemKey);
    setEditingItemValue(value);
  }, []);

  const cancelRenameItem = useCallback(() => {
    setEditingItemKey(null);
    setEditingItemValue("");
  }, []);

  const commitRenameItem = useCallback(() => {
    if (!editingItemKey) {
      return;
    }

    const currentItem = explorerItemsByKey.get(editingItemKey);

    if (!currentItem) {
      cancelRenameItem();
      return;
    }

    const nextValue = editingItemValue.trim() || currentItem.label;

    if (editingItemKey.startsWith("folder:")) {
      renameFolder(editingItemKey.slice("folder:".length), nextValue);
    } else if (editingItemKey.startsWith("document:")) {
      updateDocumentTitle(editingItemKey.slice("document:".length), nextValue, { normalize: true });
    }

    cancelRenameItem();
  }, [cancelRenameItem, editingItemKey, editingItemValue, explorerItemsByKey, renameFolder, updateDocumentTitle]);

  const commitCurrentFolderRename = useCallback(() => {
    if (!currentFolder || currentFolder.id === rootFolder?.id) {
      setIsEditingCurrentFolderName(false);
      setCurrentFolderNameDraft("");
      return;
    }

    renameFolder(currentFolder.id, currentFolderNameDraft.trim() || currentFolder.name);
    setIsEditingCurrentFolderName(false);
    setCurrentFolderNameDraft("");
  }, [currentFolder, currentFolderNameDraft, renameFolder, rootFolder?.id]);

  const cancelCurrentFolderRename = useCallback(() => {
    setIsEditingCurrentFolderName(false);
    setCurrentFolderNameDraft("");
  }, []);

  const handleSelectItem = useCallback(
    (itemKey: string, interaction: SelectionInteraction) => {
      if (!selectionMode) {
        setSelectionMode(true);
      }

      const orderedKeys = explorerItems.map((item) => item.key);

      if (interaction.range && selectionAnchorKey) {
        const rangedKeys = getSelectionRange(orderedKeys, selectionAnchorKey, itemKey);

        setSelectedItemKeys((currentKeys) => Array.from(new Set([...currentKeys, ...rangedKeys])));
        setSelectionAnchorKey(itemKey);
        return;
      }

      setSelectedItemKeys((currentKeys) =>
        currentKeys.includes(itemKey)
          ? currentKeys.filter((currentKey) => currentKey !== itemKey)
          : [...currentKeys, itemKey],
      );
      setSelectionAnchorKey(itemKey);
    },
    [explorerItems, selectionAnchorKey, selectionMode],
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const itemKey = event.active.data.current?.itemKey;
    const dragKeys = Array.isArray(event.active.data.current?.selectedKeys)
      ? event.active.data.current.selectedKeys.filter((value): value is string => typeof value === "string")
      : [];

    if (typeof itemKey !== "string") {
      setActiveDragKeys([]);
      return;
    }

    if (selectionMode) {
      const nextKeys = dragKeys.length > 0 ? dragKeys : [itemKey];

      setSelectedItemKeys(nextKeys);
      setSelectionAnchorKey(itemKey);
      setActiveDragKeys(nextKeys);
      return;
    }

    setActiveDragKeys([itemKey]);
  }, [selectionMode]);

  const clearActiveDrag = useCallback(() => {
    setActiveDragKeys([]);
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    clearActiveDrag();

    const targetType = event.over?.data.current?.type;
    const folderId = event.over?.data.current?.folderId;
    const draggedKeys = Array.isArray(event.active.data.current?.selectedKeys)
      ? event.active.data.current.selectedKeys.filter((value): value is string => typeof value === "string")
      : typeof event.active.data.current?.itemKey === "string"
        ? [event.active.data.current.itemKey]
        : [];

    if (targetType !== "folder" || typeof folderId !== "string") {
      return;
    }

    for (const itemKey of draggedKeys) {
      if (itemKey.startsWith("document:")) {
        moveDocument(itemKey.slice("document:".length), folderId);
        continue;
      }

      if (itemKey.startsWith("folder:")) {
        moveFolder(itemKey.slice("folder:".length), folderId);
      }
    }
  }, [clearActiveDrag, moveDocument, moveFolder]);

  if (!hydrated || !rootFolder || !currentFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="mx-auto w-full max-w-[1500px] px-6 py-8 lg:px-10">
        <DndContext
          collisionDetection={pointerWithin}
          onDragCancel={clearActiveDrag}
          onDragEnd={handleDragEnd}
          onDragStart={handleDragStart}
          sensors={sensors}
        >
          <div className="mb-8 flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-3xl">
              <nav className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                {currentFolder?.id !== rootFolder?.id ? (
                  <FolderDropTarget folderId={rootFolder.id} id={`breadcrumb-home:${rootFolder.id}`}>
                    {({ isOver, setNodeRef }) => (
                      <div className="flex items-center gap-2">
                        <button
                          ref={setNodeRef}
                          className={cn(
                            "rounded-sm px-1.5 py-0.5",
                            !isDragActive && "hover:text-ink",
                            isOver && "bg-primary-soft text-ink",
                          )}
                          onClick={() => openFolder(rootFolder.id)}
                          type="button"
                        >
                          Home
                        </button>
                        {breadcrumb.length > 0 ? <ChevronRight className="size-3" /> : null}
                      </div>
                    )}
                  </FolderDropTarget>
                ) : (
                  <span aria-hidden className="invisible rounded-sm px-1.5 py-0.5">
                    Home
                  </span>
                )}
                {breadcrumb.map((folder, index) => (
                  <FolderDropTarget folderId={folder.id} id={`breadcrumb-folder:${folder.id}`} key={folder.id}>
                    {({ isOver, setNodeRef }) => (
                      <div className="flex items-center gap-2">
                        <button
                          ref={setNodeRef}
                          className={cn(
                            "rounded-sm px-1.5 py-0.5",
                            !isDragActive && "hover:text-ink",
                            isOver && "bg-primary-soft text-ink",
                          )}
                          onClick={() => openFolder(folder.id)}
                          type="button"
                        >
                          {folder.name}
                        </button>
                        {index < breadcrumb.length - 1 ? <ChevronRight className="size-3" /> : null}
                      </div>
                    )}
                  </FolderDropTarget>
                ))}
              </nav>
              {currentFolder && currentFolder.id !== rootFolder?.id ? (
                <h1 className="mt-3 text-4xl font-medium tracking-[-0.03em] text-ink sm:text-5xl">
                  {isEditingCurrentFolderName ? (
                    <InlineRenameField
                      ariaLabel="Rename current folder"
                      className="text-inherit"
                      onCancel={cancelCurrentFolderRename}
                      onChange={setCurrentFolderNameDraft}
                      onCommit={commitCurrentFolderRename}
                      value={currentFolderNameDraft}
                    />
                  ) : (
                    <button
                      className="text-left outline-none"
                      onClick={() => {
                        setIsEditingCurrentFolderName(true);
                        setCurrentFolderNameDraft(currentFolder.name);
                      }}
                      style={{ font: "inherit" }}
                      type="button"
                    >
                      {currentFolderName}
                    </button>
                  )}
                </h1>
              ) : (
                <h1 className="mt-3 text-4xl font-medium tracking-[-0.03em] text-ink sm:text-5xl">{currentFolderName}</h1>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <WorkspaceAuthControls clerkEnabled={serviceStatus.clerk} />
              <div className="relative" ref={settingsMenuRef}>
                <IconButton ariaLabel="Open settings" onClick={() => setSettingsMenuOpen((open) => !open)} suppressHover={isDragActive}>
                  <Cog className="size-4" />
                </IconButton>
                <div className="absolute right-0 top-full z-30 mt-2 min-w-40">
                  <AnimatedMenu open={settingsMenuOpen}>
                    <div className="divide-y divide-line">
                      <MenuItemButton
                        onClick={() => {
                          setSettingsMenuOpen(false);
                          setTrashOpen(true);
                        }}
                      >
                        Trash
                      </MenuItemButton>
                      <MenuItemButton
                        onClick={() => {
                          setSettingsMenuOpen(false);
                          setAccountOpen(true);
                        }}
                      >
                        Account
                      </MenuItemButton>
                    </div>
                  </AnimatedMenu>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-line bg-paper shadow-[0_18px_60px_rgba(36,31,27,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-paper-2 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                {parentFolder ? (
                  <FolderDropTarget folderId={parentFolder.id} id={`parent-folder:${parentFolder.id}`}>
                    {({ isOver, setNodeRef }) => (
                      <IconButton
                        ariaLabel="Go up"
                        className={cn("text-ink", isOver && "bg-primary-soft text-ink")}
                        onClick={() => openFolder(parentFolder.id)}
                        ref={setNodeRef}
                        suppressHover={isDragActive}
                      >
                        <ArrowLeft className="size-4" />
                      </IconButton>
                    )}
                  </FolderDropTarget>
                ) : null}
                <div className="relative" ref={createMenuRef}>
                  <IconButton ariaLabel="Open create menu" className="text-ink" onClick={() => setCreateMenuOpen((open) => !open)} suppressHover={isDragActive}>
                    <Plus className="size-4" />
                  </IconButton>
                  <div className="absolute left-0 top-full z-20 mt-2 min-w-56">
                    <AnimatedMenu open={createMenuOpen} origin="top-left">
                      <div className="divide-y divide-line">
                        <MenuItemButton
                          onClick={() => {
                            setCreateMenuOpen(false);
                            createNewDraft();
                          }}
                        >
                          Blank draft
                        </MenuItemButton>
                        <MenuItemButton
                          onClick={() => {
                            openCreateFromText();
                            setCreateMenuOpen(false);
                          }}
                        >
                          Import text
                        </MenuItemButton>
                        <MenuItemButton
                          onClick={() => {
                            setCreateMenuOpen(false);
                            createNewFolder();
                          }}
                        >
                          Folder
                        </MenuItemButton>
                      </div>
                    </AnimatedMenu>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectionMode && selectedItemKeys.length > 0 ? (
                  <IconButton ariaLabel="Move selected items to trash" className="text-ink" onClick={moveSelectionToTrash} suppressHover={isDragActive}>
                    <Trash2 className="size-4" />
                  </IconButton>
                ) : null}
                <IconButton
                  active={selectionMode}
                  ariaLabel={selectionMode ? "Exit select mode" : "Enter select mode"}
                  className="text-ink"
                  onClick={handleSelectionModeToggle}
                  suppressHover={isDragActive}
                >
                  <SquareCheck className="size-4" />
                </IconButton>
              </div>
            </div>

            <div
              ref={explorerListRef}
              className="divide-y divide-line"
              onClick={() => {
                if (selectionMode) {
                  setSelectedItemKeys([]);
                  setSelectionAnchorKey(null);
                }
              }}
            >
              {explorerItems.map((item) =>
                item.kind === "folder" ? (
                  <FolderRow
                    key={item.id}
                    description={item.description}
                    deleteFolderById={removeFolder}
                    dragSelectionKeys={selectionMode && selectedItemKeySet.has(item.key) ? selectedItemKeys : [item.key]}
                    hasContent={item.hasContent}
                    id={item.id}
                    isRenaming={editingItemKey === item.key}
                    isSelected={selectedItemKeySet.has(item.key)}
                    label={item.label}
                    onActivateFolder={openFolder}
                    onRenameCancel={cancelRenameItem}
                    onRenameChange={setEditingItemValue}
                    onRenameCommit={commitRenameItem}
                    onRenameStart={startRenameItem}
                    onSelectItem={handleSelectItem}
                    renameValue={editingItemValue}
                    selectionMode={selectionMode}
                    suppressDrop={activeDragKeySet.has(item.key)}
                    suppressHover={isDragActive}
                    suppressOpacity={activeDragKeySet.has(item.key)}
                    updatedLabel={item.updatedLabel}
                  />
                ) : (
                  <DraggableDocumentRow
                    deleteDocumentById={removeDocument}
                    dragSelectionKeys={selectionMode && selectedItemKeySet.has(item.key) ? selectedItemKeys : [item.key]}
                    id={item.id}
                    isRenaming={editingItemKey === item.key}
                    isSelected={selectedItemKeySet.has(item.key)}
                    key={item.id}
                    label={item.label}
                    onActivateDocument={openDocument}
                    onRenameCancel={cancelRenameItem}
                    onRenameChange={setEditingItemValue}
                    onRenameCommit={commitRenameItem}
                    onRenameStart={startRenameItem}
                    onSelectItem={handleSelectItem}
                    renameValue={editingItemValue}
                    selectionMode={selectionMode}
                    suppressHover={isDragActive}
                    suppressOpacity={activeDragKeySet.has(item.key)}
                    updatedLabel={item.updatedLabel}
                  />
                ),
              )}

              {explorerItems.length === 0 ? (
                <div className="px-5 py-10 text-sm text-muted">
                  Empty folder.
                </div>
              ) : null}
            </div>
          </div>
          <DragOverlay dropAnimation={null} modifiers={dragOverlayModifiers}>
            {activeDragItems.length > 0 ? <DragPreview items={activeDragItems} /> : null}
          </DragOverlay>
        </DndContext>
      </section>

      {createFromTextOpen ? (
        <div className="fixed inset-0 z-40 bg-ink/35 p-3 sm:p-6" onClick={resetCreateFromText}>
          <div
            className="mx-auto flex h-full w-full max-w-[1240px] flex-col overflow-hidden border border-line bg-paper shadow-[0_28px_100px_rgba(15,23,42,0.28)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-paper-2 px-6 py-5 lg:px-8">
              <div>
                <div className="mt-2 text-2xl font-medium tracking-[-0.02em] text-ink sm:text-3xl">
                  Import text
                </div>
              </div>
              <IconButton ariaLabel="Close import text modal" onClick={resetCreateFromText}>
                <X className="size-4" />
              </IconButton>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-5 px-6 py-5 lg:px-8 lg:py-6">
              <div className="grid gap-3 lg:grid-cols-2">
                {DRAFT_FROM_TEXT_MODE_OPTIONS.map((option) => {
                  const active = option.id === createFromTextMode;

                  return (
                    <button
                      className={cn(
                        "border px-5 py-5 text-left transition",
                        active ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:bg-paper-2",
                      )}
                      key={option.id}
                      onClick={() => setCreateFromTextMode(option.id)}
                      type="button"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-lg font-medium tracking-[-0.01em] sm:text-xl">{option.label}</div>
                          <div className={cn("mt-3 text-[11px] leading-6", active ? "text-paper/80" : "text-muted")}>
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
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-2">
                <div className="border border-line bg-paper">
                  <Input
                    className="h-12"
                    id="draft-from-text-prompt"
                    onChange={(event) => setCreateFromTextPrompt(event.target.value)}
                    placeholder="Optional prompt: academic essay, personal blog, restrained editorial voice..."
                    value={createFromTextPrompt}
                  />
                </div>
              </div>

              <div className="min-h-0 flex-1">
                <Textarea
                  className="h-full min-h-[360px] resize-none overflow-y-auto border border-line bg-paper px-4 py-4"
                  onChange={(event) => setImportText(event.target.value)}
                  placeholder={selectedCreateFromTextMode.placeholder}
                  value={importText}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                {createError ? <div className="text-sm text-rose-700">{createError}</div> : <div />}
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={resetCreateFromText} type="button" variant="line">
                    Cancel
                  </Button>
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
          </div>
        </div>
      ) : null}

      {trashOpen ? (
        <div className="fixed inset-0 z-40 bg-ink/35 px-4 py-6 sm:px-6" onClick={() => setTrashOpen(false)}>
          <div
            className="mx-auto flex h-full w-full max-w-[1080px] flex-col overflow-hidden border border-line bg-paper shadow-[0_24px_80px_rgba(15,23,42,0.22)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-paper-2 px-6 py-5">
              <div>
                <div className="text-2xl font-medium tracking-[-0.02em] text-ink sm:text-3xl">Trash</div>
                <div className="mt-2 text-sm leading-6 text-muted">
                  Changes to deleted drafts and folders can be restored within {TRASH_RETENTION_DAYS} days.
                </div>
              </div>
              <IconButton ariaLabel="Close trash" onClick={() => setTrashOpen(false)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-line">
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
        </div>
      ) : null}

      {accountOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 px-4 py-6" onClick={() => setAccountOpen(false)}>
          <div
            className="max-h-[min(88vh,920px)] w-full max-w-[980px] overflow-visible"
            onClick={(event) => event.stopPropagation()}
          >
            <AccountSettingsPanel clerkEnabled={serviceStatus.clerk} />
          </div>
        </div>
      ) : null}

      {pendingTrashConfirmation ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 px-4"
          onClick={handleDeleteModalBackdrop}
        >
          <div
            className="w-full max-w-lg border border-line bg-paper-2 shadow-[0_24px_80px_rgba(15,23,42,0.2)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="px-6 py-6">
              <div className="text-xl font-medium text-ink">
                {pendingTrashConfirmation.heading}
              </div>
              <div className="mt-3 text-sm leading-6 text-muted">
                You can restore it for the next {TRASH_RETENTION_DAYS} days.
              </div>
              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <Button className="bg-ink text-paper hover:bg-slate-700" onClick={handleDeleteModalClose} type="button">
                  Cancel
                </Button>
                <Button className="bg-[#b42318] text-paper hover:bg-[#912018]" onClick={confirmTrashConfirmation} type="button">
                  Move to trash
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
