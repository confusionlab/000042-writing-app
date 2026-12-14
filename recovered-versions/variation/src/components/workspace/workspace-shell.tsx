"use client";

import {
  useCallback,
  type CSSProperties,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useAction } from "convex/react";
import {
  type CollisionDetection,
  DndContext,
  DragOverlay,
  PointerSensor,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  Check,
  GripVertical,
  House,
  Plus,
  Redo2,
  RefreshCw,
  Undo2,
  Upload,
  WandSparkles,
} from "lucide-react";

import { api } from "../../../convex/_generated/api";
import { PolishPointEditor } from "@/components/workspace/polish-point-editor";
import { useWorkspaceHistoryController } from "@/components/workspace/use-workspace-history-controller";
import { AnimatedMenu, MenuItemButton } from "@/components/ui/animated-menu";
import { Button } from "@/components/ui/button";
import { EditableField } from "@/components/ui/editable-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  type OutlineResult,
  type RefreshLabelsInput,
  type RefreshLabelsResult,
  type ReviewInput,
  type ReviewResult,
  type RewriteResult,
  type StructureResult,
} from "@/lib/ai/schemas";
import { captureClientEvent } from "@/lib/analytics";
import {
  defaultBeatLabel,
  defaultPointLabel,
  pointToParagraph,
  resolveCommentRewriteContext,
  resolveSelectionAnchor,
} from "@/lib/domain/editor";
import { documentToJson, documentToMarkdown, documentToPlainText } from "@/lib/domain/export";
import {
  DEFAULT_DOCUMENT_TITLE,
  type CommentThread,
  type EditorMode,
  POINT_COLOR_ORDER,
  type PointColor,
  type Suggestion,
  type WritingDocument,
  createEmptyBeat,
  createEmptyPoint,
  createEmptySection,
  stampNow,
} from "@/lib/domain/schema";
import { getTrackedHistoryAttributes, isEditableElement } from "@/lib/workspace/history-targets";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { downloadTextFile, ensureClosingPunctuation, createId, cn, normalizeLabelText } from "@/lib/utils";

type WorkspaceShellProps = {
  activeDocumentId?: string;
};

type ActiveSelection = {
  end: number;
  overlayLeft: number;
  overlayTop: number;
  pointId: string;
  sectionId: string;
  start: number;
  text: string;
};

type BlockKind = "section" | "point" | "beat";

type BlockReference =
  | { kind: "section"; id: string; sectionId: string }
  | { kind: "point"; id: string; sectionId: string; pointId: string }
  | { kind: "beat"; beatId: string; id: string; pointId: string; sectionId: string };

type BlockSelectionState = {
  ids: string[];
  kind: BlockKind;
};

type PendingEditorFocus = {
  blockId: string;
  role: EditorBlockRole;
};

type ToneEditorRow = {
  id: string;
  value: string;
};

type BlockMenuState =
  | { kind: "section"; sectionId: string }
  | { kind: "point"; pointId: string; sectionId: string }
  | { beatId: string; kind: "beat"; pointId: string; sectionId: string };

function isEditorBlockRole(value: string | undefined): value is EditorBlockRole {
  return value === "section" || value === "point" || value === "beat" || value === "beat-body";
}

type ActiveCommentOverlay = {
  commentId: string;
  overlayLeft: number;
  overlayTop: number;
  pointId: string;
};

type CommentPromptState =
  | { commentId: string; mode: "retry" }
  | { commentId: string; mode: "follow-up"; suggestionId: string };

type PointSnapshot = {
  id: string;
  label?: string;
  sectionId: string;
  sectionTitle: string;
  text: string;
};

type RefreshLabelSnapshot = RefreshLabelsInput["points"][number];
type ReviewPointSnapshot = ReviewInput["points"][number];
type DragKind = BlockKind;

type ActiveDragState = {
  height: number;
  html: string;
  id: string;
  kind: DragKind;
  selectedIds: string[];
  width: number;
};

type SortableBlockProps = {
  children: (dragHandleProps: {
    attributes: Record<string, unknown>;
    isDragging: boolean;
    listeners: Record<string, unknown> | undefined;
  }) => React.ReactNode;
  className?: string;
  data?: Record<string, unknown>;
  id: string;
};

const POINT_COLOR_STYLES: Record<PointColor, { border: string; label: string; highlight: string; swatch: string }> = {
  blue: { border: "#2563eb", label: "Blue", highlight: "#bfdbfe", swatch: "#60a5fa" },
  brown: { border: "#7c543a", label: "Brown", highlight: "#d6c0ae", swatch: "#9a6d4d" },
  gray: { border: "#52525b", label: "Gray", highlight: "#d4d4d8", swatch: "#71717a" },
  green: { border: "#15803d", label: "Green", highlight: "#bbf7d0", swatch: "#4ade80" },
  orange: { border: "#c2410c", label: "Orange", highlight: "#fed7aa", swatch: "#fb923c" },
  pink: { border: "#be185d", label: "Pink", highlight: "#fbcfe8", swatch: "#f472b6" },
  purple: { border: "#7c3aed", label: "Purple", highlight: "#ddd6fe", swatch: "#a78bfa" },
  red: { border: "#b91c1c", label: "Red", highlight: "#fecaca", swatch: "#f87171" },
  yellow: { border: "#a16207", label: "Yellow", highlight: "#fde68a", swatch: "#facc15" },
};

const MODE_TOGGLE_ANIMATION_MS = 320;
const COMMENT_SUGGESTION_OPTION_COUNT = 3;
const MODE_OPTIONS: Array<{ label: string; value: EditorMode }> = [
  { label: "Outline", value: "outline" },
  { label: "Draft", value: "draft" },
  { label: "Polish", value: "polish" },
];

const EDITOR_BLOCK_SELECTOR = "[data-editor-block]";
const SECTION_GAP_PREFIX = "section-gap:";
const SECTION_END_DROP_ID = "section-drop:end";
const POINT_GAP_PREFIX = "point-gap:";
const POINT_END_DROP_PREFIX = "point-drop:end:";
const BEAT_GAP_PREFIX = "beat-gap:";
const BEAT_END_DROP_PREFIX = "beat-drop:end:";
const EDITOR_SCROLL_TARGET_SELECTOR = ".section-block, .point-block, .beat-block";
const DRAG_PREVIEW_ATTR = "data-drag-preview-id";
const DOCUMENT_SECTIONS_BODY_ATTR = "data-document-sections-body";
const SECTION_POINTS_BODY_ATTR = "data-section-points-body";
const POINT_BEATS_BODY_ATTR = "data-point-beats-body";
type EditorBlockRole = "section" | "point" | "beat" | "beat-body";

function isVisibleEditorBlock(element: HTMLElement) {
  return element.getClientRects().length > 0;
}

function focusEditorBlock(element: HTMLElement, options?: FocusOptions) {
  element.focus(options);

  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
    const position = element.value.length;
    element.setSelectionRange(position, position);
    return;
  }

  if (!element.isContentEditable) {
    return;
  }

  const selection = window.getSelection();

  if (!selection) {
    return;
  }

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function findEditorBlockById(container: HTMLElement, blockId: string, role: EditorBlockRole) {
  return Array.from(container.querySelectorAll<HTMLElement>(EDITOR_BLOCK_SELECTOR)).find(
    (element) => element.dataset.editorBlock === role && element.dataset.editorId === blockId,
  );
}

function findSectionRecord(document: WritingDocument, sectionId: string) {
  return document.sections.find((section) => section.id === sectionId);
}

function findPointRecord(document: WritingDocument, sectionId: string, pointId: string) {
  return findSectionRecord(document, sectionId)?.points.find((point) => point.id === pointId);
}

function getCurrentSectionVariationId(document: WritingDocument, sectionId: string) {
  return findSectionRecord(document, sectionId)?.activeVariationId ?? null;
}

function sectionHistoryTarget(section: WritingDocument["sections"][number]) {
  return `section:${section.id}:${section.activeVariationId}`;
}

function pointHistoryTarget(point: WritingDocument["sections"][number]["points"][number]) {
  return `point:${point.id}:${point.activeVariationId}`;
}

function beatHistoryTarget(beat: WritingDocument["sections"][number]["points"][number]["beats"][number]) {
  return `beat:${beat.id}:${beat.activeVariationId}`;
}

function beatBodyHistoryTarget(beat: WritingDocument["sections"][number]["points"][number]["beats"][number]) {
  return `beat-body:${beat.id}:${beat.activeVariationId}`;
}

function polishPointHistoryTarget(point: WritingDocument["sections"][number]["points"][number]) {
  return `polish-point:${point.id}:${point.activeVariationId}`;
}

function toneHistoryTarget(documentId: string, toneIndex: number) {
  return `document-tone:${documentId}:${toneIndex}`;
}

function isCommentVisibleInDocument(document: WritingDocument, comment: CommentThread) {
  const section = findSectionRecord(document, comment.sectionId);
  const point = section?.points.find((candidate) => candidate.id === comment.pointId);

  if (!section || !point) {
    return false;
  }

  if (comment.sectionVariationId && comment.sectionVariationId !== section.activeVariationId) {
    return false;
  }

  if (comment.pointVariationId && comment.pointVariationId !== point.activeVariationId) {
    return false;
  }

  if (comment.anchor.beatVariationIds.length === 0) {
    return true;
  }

  return comment.anchor.beatIds.every((beatId, index) => {
    const beat = point.beats.find((candidate) => candidate.id === beatId);
    const beatVariationId = comment.anchor.beatVariationIds[index];

    if (!beat || !beatVariationId) {
      return false;
    }

    return beat.activeVariationId === beatVariationId;
  });
}

function findEditorScrollTarget(element: HTMLElement) {
  return element.closest<HTMLElement>(EDITOR_SCROLL_TARGET_SELECTOR) ?? element;
}

function isBlockVisibleInScrollArea(scrollArea: HTMLElement, element: HTMLElement) {
  const scrollAreaRect = scrollArea.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();

  return elementRect.top >= scrollAreaRect.top && elementRect.bottom <= scrollAreaRect.bottom;
}

function scrollBlockIntoViewIfNeeded(scrollArea: HTMLElement, element: HTMLElement) {
  const scrollTarget = findEditorScrollTarget(element);

  if (isBlockVisibleInScrollArea(scrollArea, scrollTarget)) {
    return;
  }

  scrollTarget.scrollIntoView({
    behavior: "smooth",
    block: "center",
    inline: "nearest",
  });
}

function blockMenuKey(menu: BlockMenuState) {
  if (menu.kind === "section") {
    return `section:${menu.sectionId}`;
  }

  if (menu.kind === "point") {
    return `point:${menu.pointId}`;
  }

  return `beat:${menu.beatId}`;
}

function getBlockId(reference: BlockReference) {
  return reference.id;
}

function promoteBlockReference(reference: BlockReference | null, kind: BlockKind): BlockReference | null {
  if (!reference) {
    return null;
  }

  if (reference.kind === kind) {
    return reference;
  }

  if (kind === "section") {
    return { id: reference.sectionId, kind: "section", sectionId: reference.sectionId };
  }

  if (kind === "point" && reference.kind === "beat") {
    return {
      id: reference.pointId,
      kind: "point",
      pointId: reference.pointId,
      sectionId: reference.sectionId,
    };
  }

  return null;
}

function isAncestorBlockReference(ancestor: BlockReference, descendant: BlockReference) {
  if (ancestor.kind === "section") {
    return ancestor.sectionId === descendant.sectionId && ancestor.id !== descendant.id;
  }

  if (ancestor.kind === "point") {
    return descendant.kind === "beat" && ancestor.pointId === descendant.pointId;
  }

  return false;
}

function isToggleSelectionEvent(event: Pick<ReactMouseEvent<HTMLElement>, "ctrlKey" | "metaKey">) {
  return event.metaKey || event.ctrlKey;
}

function resolveEditorBlockReference(document: WritingDocument, element: HTMLElement | null): BlockReference | null {
  if (!element?.dataset.editorId || !isEditorBlockRole(element.dataset.editorBlock)) {
    return null;
  }

  const blockId = element.dataset.editorId;
  const role = element.dataset.editorBlock;

  if (role === "section") {
    return { id: blockId, kind: "section", sectionId: blockId };
  }

  if (role === "point") {
    const pointLocation = findPointLocation(document, blockId);

    if (!pointLocation) {
      return null;
    }

    return {
      id: blockId,
      kind: "point",
      pointId: blockId,
      sectionId: pointLocation.section.id,
    };
  }

  const beatLocation = findBeatLocation(document, blockId);

  if (!beatLocation) {
    return null;
  }

  return {
    beatId: blockId,
    id: blockId,
    kind: "beat",
    pointId: beatLocation.point.id,
    sectionId: beatLocation.section.id,
  };
}

function sortIdsByDocumentOrder(document: WritingDocument, kind: BlockKind, ids: string[]) {
  const targetIds = new Set(ids);

  if (kind === "section") {
    return document.sections.filter((section) => targetIds.has(section.id)).map((section) => section.id);
  }

  if (kind === "point") {
    return document.sections.flatMap((section) =>
      section.points.filter((point) => targetIds.has(point.id)).map((point) => point.id),
    );
  }

  return document.sections.flatMap((section) =>
    section.points.flatMap((point) => point.beats.filter((beat) => targetIds.has(beat.id)).map((beat) => beat.id)),
  );
}

function countSelectedBeforeIndex(items: string[], selectedIds: Set<string>, index: number) {
  let count = 0;

  for (let itemIndex = 0; itemIndex < Math.min(index, items.length); itemIndex += 1) {
    if (selectedIds.has(items[itemIndex])) {
      count += 1;
    }
  }

  return count;
}

function arraysEqual(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function wouldMoveSelectedIdsChangeOrder(order: string[], selectedIds: string[], targetIndex: number) {
  const selectedIdSet = new Set(selectedIds);
  const filteredOrder = order.filter((id) => !selectedIdSet.has(id));
  const boundedTargetIndex = Math.max(0, Math.min(targetIndex, filteredOrder.length));
  const nextOrder = [
    ...filteredOrder.slice(0, boundedTargetIndex),
    ...selectedIds,
    ...filteredOrder.slice(boundedTargetIndex),
  ];

  return !arraysEqual(order, nextOrder);
}

function resolveSectionRange(document: WritingDocument, anchorSectionId: string, targetSectionId: string) {
  const anchorIndex = document.sections.findIndex((section) => section.id === anchorSectionId);
  const targetIndex = document.sections.findIndex((section) => section.id === targetSectionId);

  if (anchorIndex < 0 || targetIndex < 0) {
    return null;
  }

  const [startIndex, endIndex] = anchorIndex <= targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];

  return {
    ids: document.sections.slice(startIndex, endIndex + 1).map((section) => section.id),
    kind: "section" as const,
  };
}

function resolvePointRange(
  document: WritingDocument,
  anchor: Extract<BlockReference, { kind: "point" }>,
  target: Extract<BlockReference, { kind: "point" }>,
) {
  if (anchor.sectionId !== target.sectionId) {
    return resolveSectionRange(document, anchor.sectionId, target.sectionId);
  }

  const section = findSectionRecord(document, anchor.sectionId);

  if (!section) {
    return null;
  }

  const anchorIndex = section.points.findIndex((point) => point.id === anchor.id);
  const targetIndex = section.points.findIndex((point) => point.id === target.id);

  if (anchorIndex < 0 || targetIndex < 0) {
    return null;
  }

  const [startIndex, endIndex] = anchorIndex <= targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];

  return {
    ids: section.points.slice(startIndex, endIndex + 1).map((point) => point.id),
    kind: "point" as const,
  };
}

function resolveBeatRange(document: WritingDocument, anchor: Extract<BlockReference, { kind: "beat" }>, target: Extract<BlockReference, { kind: "beat" }>) {
  if (anchor.pointId === target.pointId) {
    const point = findPointRecord(document, anchor.sectionId, anchor.pointId);

    if (!point) {
      return null;
    }

    const anchorIndex = point.beats.findIndex((beat) => beat.id === anchor.id);
    const targetIndex = point.beats.findIndex((beat) => beat.id === target.id);

    if (anchorIndex < 0 || targetIndex < 0) {
      return null;
    }

    const [startIndex, endIndex] = anchorIndex <= targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];

    return {
      ids: point.beats.slice(startIndex, endIndex + 1).map((beat) => beat.id),
      kind: "beat" as const,
    };
  }

  if (anchor.sectionId === target.sectionId) {
    return resolvePointRange(
      document,
      { id: anchor.pointId, kind: "point", pointId: anchor.pointId, sectionId: anchor.sectionId },
      { id: target.pointId, kind: "point", pointId: target.pointId, sectionId: target.sectionId },
    );
  }

  return resolveSectionRange(document, anchor.sectionId, target.sectionId);
}

function resolveRangeSelection(document: WritingDocument, anchor: BlockReference, target: BlockReference) {
  if (anchor.kind !== target.kind) {
    return null;
  }

  if (anchor.kind === "section") {
    return resolveSectionRange(document, anchor.sectionId, target.sectionId);
  }

  if (anchor.kind === "point") {
    return resolvePointRange(
      document,
      anchor as Extract<BlockReference, { kind: "point" }>,
      target as Extract<BlockReference, { kind: "point" }>,
    );
  }

  return resolveBeatRange(
    document,
    anchor as Extract<BlockReference, { kind: "beat" }>,
    target as Extract<BlockReference, { kind: "beat" }>,
  );
}

function escapeAttributeSelectorValue(value: string) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }

  return value.replace(/["\\]/g, "\\$&");
}

function getDragPreviewElement(id: string) {
  return document.querySelector<HTMLElement>(
    `[${DRAG_PREVIEW_ATTR}="${escapeAttributeSelectorValue(id)}"]`,
  );
}

function createActiveDragState(id: string, kind: DragKind, selectedIds: string[]): ActiveDragState | null {
  const orderedIds = selectedIds.length > 0 ? selectedIds : [id];
  const elements = orderedIds
    .map((selectedId) => getDragPreviewElement(selectedId))
    .filter((element): element is HTMLElement => element !== null);

  if (elements.length === 0) {
    return null;
  }

  const rects = elements.map((element) => element.getBoundingClientRect());
  const width = Math.max(...rects.map((rect) => rect.width));
  let height = 0;
  const htmlParts: string[] = [];

  rects.forEach((rect, index) => {
    if (index > 0) {
      const previousRect = rects[index - 1];
      const gap = Math.max(0, rect.top - previousRect.bottom);

      if (gap > 0) {
        htmlParts.push(`<div aria-hidden="true" style="height:${gap}px"></div>`);
        height += gap;
      }
    }

    htmlParts.push(elements[index].outerHTML);
    height += rect.height;
  });

  return {
    height,
    html:
      elements.length === 1
        ? elements[0].outerHTML
        : `<div class="drag-preview-stack">${htmlParts.join("")}</div>`,
    id,
    kind,
    selectedIds: orderedIds,
    width,
  };
}

function doesBlockMenuTargetExist(document: WritingDocument, menu: BlockMenuState | null) {
  if (!menu) {
    return true;
  }

  if (menu.kind === "section") {
    return findSectionRecord(document, menu.sectionId) !== undefined;
  }

  if (menu.kind === "point") {
    return findPointLocation(document, menu.pointId) !== null;
  }

  return findBeatLocation(document, menu.beatId) !== null;
}

function SortableBlock({ children, className, data, id }: SortableBlockProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({
    data,
    id,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(className, isDragging && "pointer-events-none")}
      {...{ [DRAG_PREVIEW_ATTR]: id }}
    >
      {children({
        attributes: attributes as unknown as Record<string, unknown>,
        isDragging,
        listeners: listeners as Record<string, unknown> | undefined,
      })}
    </div>
  );
}

function DroppableZone({
  children,
  className,
  data,
  id,
}: {
  children: ReactNode;
  className?: string;
  data?: Record<string, unknown>;
  id: string;
}) {
  const { setNodeRef } = useDroppable({ data, id });

  return (
    <div ref={setNodeRef} className={className}>
      {children}
    </div>
  );
}

function DropIndicator({ active, className }: { active: boolean; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none transition-[height,margin,opacity]",
        active ? "z-20 my-1 h-[2px] bg-[#6f8fb8] opacity-100" : "my-0 h-0 bg-transparent opacity-0",
        className,
      )}
    />
  );
}

function getDropLineInsetClass(kind: "point" | "beat", mode: EditorMode) {
  if (kind === "point") {
    return mode === "outline" ? "left-6 right-0" : mode === "polish" ? "left-4 right-4" : "inset-x-0";
  }

  return mode === "outline" ? "left-12 right-0" : mode === "polish" ? "left-3 right-3" : "inset-x-0";
}

function DragPreview({ height, html, width }: { height: number; html: string; width: number }) {
  const previewRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const root = previewRef.current;

    if (!root) {
      return;
    }

    root.querySelectorAll<HTMLElement>("[contenteditable='true']").forEach((element) => {
      element.setAttribute("contenteditable", "false");
    });
    root.querySelectorAll<HTMLElement>("textarea, input, button, [role='textbox']").forEach((element) => {
      element.setAttribute("tabindex", "-1");
    });
  }, [html]);

  return (
    <div
      ref={previewRef}
      className="drag-preview pointer-events-none opacity-60"
      style={{ height, width }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function ModeToggle({
  mode,
  onChange,
}: {
  mode: EditorMode;
  onChange: (mode: EditorMode) => void;
}) {
  const [enteringMode, setEnteringMode] = useState<EditorMode | null>(null);
  const [exitingMode, setExitingMode] = useState<EditorMode | null>(null);
  const animationTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (animationTimeoutRef.current !== null) {
        window.clearTimeout(animationTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div className="editor-mode-toggle flex flex-wrap items-center justify-center gap-2 sm:gap-3">
      {MODE_OPTIONS.map((option) => (
        <button
          key={option.value}
          className={cn(
            "editor-mode-trigger inline-flex items-center justify-center border-none bg-transparent px-1.5 py-1 text-[13px] tracking-[0.02em]",
            `editor-mode-trigger-${option.value}`,
            mode === option.value ? "is-selected text-ink opacity-100" : "text-muted opacity-45 hover:opacity-100",
            enteringMode === option.value && "is-entering",
            exitingMode === option.value && "is-exiting",
          )}
          aria-pressed={mode === option.value}
          onClick={() => {
            if (mode !== option.value) {
              setEnteringMode(option.value);
              setExitingMode(mode);

              if (animationTimeoutRef.current !== null) {
                window.clearTimeout(animationTimeoutRef.current);
              }

              animationTimeoutRef.current = window.setTimeout(() => {
                setEnteringMode((currentMode) => (currentMode === option.value ? null : currentMode));
                setExitingMode((currentMode) => (currentMode === mode ? null : currentMode));
                animationTimeoutRef.current = null;
              }, MODE_TOGGLE_ANIMATION_MS);

              onChange(option.value);
            }
          }}
          type="button"
        >
          <span className="editor-mode-trigger-label relative z-10">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

function DragHandle({
  active,
  className,
  attributes,
  listeners,
  selected,
  onClick,
}: {
  active?: boolean;
  className?: string;
  attributes: Record<string, unknown>;
  listeners: Record<string, unknown> | undefined;
  selected?: boolean;
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      aria-expanded={active}
      aria-haspopup="menu"
      className={cn(
        "inline-flex h-6 items-center justify-center rounded-sm bg-transparent px-0 text-muted transition hover:bg-[rgba(205,191,174,0.5)] hover:text-ink",
        (active || selected) && "text-ink",
        className,
      )}
      onClick={onClick}
      type="button"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-4" />
    </button>
  );
}

function BlockControls({
  addLabel,
  className,
  containerRef,
  dragging,
  scopeClass,
  menu,
  menuOpen,
  onAdd,
  onMenuToggle,
  selected,
  dragHandleProps,
}: {
  addLabel: string;
  className?: string;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  dragging?: boolean;
  menu?: React.ReactNode;
  menuOpen?: boolean;
  scopeClass: string;
  onAdd: () => void;
  onMenuToggle?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  selected?: boolean;
  dragHandleProps: {
    attributes: Record<string, unknown>;
    listeners: Record<string, unknown> | undefined;
  };
}) {
  return (
    <div
      ref={containerRef}
      data-menu-open={menuOpen ? "true" : undefined}
      className={cn(
        "block-controls absolute top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 opacity-0 pointer-events-none transition",
        menuOpen && "z-50 opacity-100 pointer-events-auto",
        dragging && "opacity-0 pointer-events-none",
        scopeClass,
        className,
      )}
      style={{ left: "calc(var(--control-gutter-width) * -1)" }}
    >
      <button
        aria-label={addLabel}
        className="inline-flex h-6 items-center justify-center rounded-sm bg-transparent px-0 text-muted transition hover:bg-[rgba(205,191,174,0.5)] hover:text-ink"
        onClick={onAdd}
        type="button"
      >
        <Plus className="size-4" />
      </button>
      <div className="relative">
        <DragHandle
          active={menuOpen}
          attributes={dragHandleProps.attributes}
          listeners={dragHandleProps.listeners}
          selected={selected}
          onClick={onMenuToggle}
        />
        {menu ? (
          <div className="absolute right-full top-1/2 z-[60] mr-[6px] min-w-52 -translate-y-1/2">
            <AnimatedMenu open={Boolean(menuOpen)} origin="right-center">
              {menu}
            </AnimatedMenu>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function BlockFieldWrapper({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  if (!className) {
    return <>{children}</>;
  }

  return <div className={className}>{children}</div>;
}

function BlockLabelField({
  mode,
  className,
  historyTarget,
  navigationId,
  navigationRole,
  onKeyDown,
  omitBaseFontSize,
  style,
  wrapperClassName,
  ...props
}: {
  historyTarget?: string;
  mode: EditorMode;
  navigationId: string;
  navigationRole: string;
  omitBaseFontSize?: boolean;
  wrapperClassName?: string;
} & ComponentProps<typeof Textarea>) {
  return (
    <BlockFieldWrapper className={wrapperClassName}>
      <EditableField
        autosize
        baseClassName={cn(
          "min-h-0 font-serif font-semibold placeholder:font-semibold",
          mode === "outline" && navigationRole === "beat" ? "font-normal placeholder:font-normal" : undefined,
          mode === "outline" ? "py-0" : undefined,
          mode === "draft" ? "px-0" : undefined,
        )}
        baseStyle={{
          ...(omitBaseFontSize ? {} : { fontSize: "var(--beat-label-size)" }),
          fontFamily: "var(--font-serif)",
          fontWeight: mode === "outline" && navigationRole === "beat" ? 400 : 600,
          lineHeight: mode === "outline" ? 1.6 : "var(--beat-label-line-height)",
        }}
        className={className}
        historyTarget={historyTarget}
        multiline
        navigationId={navigationId}
        navigationRole={navigationRole}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
          }

          onKeyDown?.(event);
        }}
        rows={1}
        style={style}
        {...props}
      />
    </BlockFieldWrapper>
  );
}

function HighlightedPointLabelField({
  autoFocus,
  className,
  color,
  historyTarget,
  mode,
  onBlur,
  onChange,
  onFocus,
  onKeyDown,
  navigationId,
  placeholder,
  spellCheck = true,
  style,
  value,
  ...props
}: {
  color: PointColor;
  historyTarget?: string;
  mode: EditorMode;
  navigationId: string;
} & Omit<ComponentProps<typeof Textarea>, "multiline">) {
  const pointLabelRef = useRef<HTMLElement | null>(null);
  const mergedStyle = {
    backgroundColor: POINT_COLOR_STYLES[color].highlight,
    fontFamily: "var(--font-serif)",
    fontSize: mode === "outline" ? "var(--beat-label-size)" : "2.25rem",
    fontWeight: mode === "outline" ? 400 : 600,
    lineHeight: "var(--beat-label-line-height)",
    ...style,
  };
  const content = typeof value === "string" ? value : "";

  useEffect(() => {
    if (!pointLabelRef.current) {
      return;
    }

    if (pointLabelRef.current.textContent !== content) {
      pointLabelRef.current.textContent = content;
    }
  }, [content]);

  useEffect(() => {
    if (!autoFocus || !pointLabelRef.current) {
      return;
    }

    focusEditorBlock(pointLabelRef.current);
  }, [autoFocus]);

  return (
    <mark
      ref={pointLabelRef}
      className={cn(
        "editable-singleline-field inline px-1 font-serif font-semibold text-ink outline-none [box-decoration-break:clone] [-webkit-box-decoration-break:clone]",
        mode === "outline" ? "font-normal" : undefined,
        mode === "outline" ? "mt-2" : undefined,
        className,
      )}
      contentEditable
      data-editor-id={navigationId}
      data-editor-block="point"
      data-placeholder={placeholder}
      {...getTrackedHistoryAttributes(historyTarget ?? `point:${navigationId}`)}
      onBlur={onBlur as React.FocusEventHandler<HTMLElement> | undefined}
      onFocus={onFocus as React.FocusEventHandler<HTMLElement> | undefined}
      onInput={(event) =>
        onChange?.({
          target: {
            value: event.currentTarget.textContent?.replace(/\n/g, " ") ?? "",
          },
        } as never)
      }
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
        }

        onKeyDown?.(event as unknown as ReactKeyboardEvent<HTMLTextAreaElement>);
      }}
      role="textbox"
      spellCheck={spellCheck}
      style={mergedStyle}
      suppressContentEditableWarning
      {...props}
    />
  );
}

function PointLabelField({
  color,
  historyTarget,
  mode,
  navigationId,
  ...props
}: { color: PointColor; historyTarget?: string; mode: EditorMode; navigationId: string } & ComponentProps<typeof Textarea>) {
  return (
    <HighlightedPointLabelField
      color={color}
      historyTarget={historyTarget}
      mode={mode}
      navigationId={navigationId}
      {...props}
    />
  );
}

function SectionLabelField({
  mode,
  className,
  historyTarget,
  navigationId,
  onKeyDown,
  style,
  ...props
}: { historyTarget?: string; mode: EditorMode; navigationId: string } & ComponentProps<typeof Textarea>) {
  return (
    <BlockLabelField
      mode={mode}
      historyTarget={historyTarget}
      navigationId={navigationId}
      navigationRole="section"
      className={cn(mode === "outline" ? "px-0 mt-2" : "section-label-field px-0", className)}
      omitBaseFontSize
      onKeyDown={onKeyDown}
      style={
        mode === "outline"
          ? {
              fontSize: "var(--beat-label-size)",
              lineHeight: 1.6,
              minHeight: "0",
              ...style,
            }
          : style
      }
      {...props}
    />
  );
}

function VariationTabs({
  activeVariationId,
  onRename,
  onSwitch,
  variants,
}: {
  activeVariationId: string;
  onRename: (variationId: string, name: string) => void;
  onSwitch: (variationId: string) => void;
  variants: Array<{ id: string; name?: string }>;
}) {
  if (variants.length <= 1) {
    return null;
  }

  const activeIndex = variants.findIndex((variation) => variation.id === activeVariationId);
  const activeVariation = variants[activeIndex] ?? variants[0];

  if (!activeVariation) {
    return null;
  }

  return (
    <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted">
      <div className="flex flex-wrap items-center gap-1">
        {variants.map((variation, index) => {
          const isActive = variation.id === activeVariation.id;

          return (
            <button
              key={variation.id}
              className={cn(
                "min-w-6 border border-transparent px-1.5 py-0.5 text-[10px] transition",
                isActive ? "border-line bg-paper-3 text-ink" : "hover:border-line hover:text-ink",
              )}
              onClick={() => onSwitch(variation.id)}
              type="button"
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      <Input
        className="h-6 min-w-0 max-w-[12rem] border-b border-line/70 px-1 text-[10px] uppercase tracking-[0.14em] text-muted placeholder:text-muted/55"
        maxLength={80}
        onChange={(event) => onRename(activeVariation.id, event.target.value)}
        placeholder={`Variation ${activeIndex + 1}`}
        value={activeVariation.name ?? ""}
      />
    </div>
  );
}

function BeatBodyField({
  mode,
  className,
  historyTarget,
  navigationId,
  style,
  wrapperClassName,
  ...props
}: { historyTarget?: string; mode: EditorMode; navigationId: string; wrapperClassName?: string } & ComponentProps<typeof Textarea>) {
  return (
    <BlockFieldWrapper className={wrapperClassName}>
      <EditableField
        multiline
        baseClassName={cn(
          "min-h-0 font-serif font-normal placeholder:font-normal",
          "py-0",
          mode === "draft" ? "px-0" : undefined,
        )}
        baseStyle={{
          fontFamily: "var(--font-serif)",
          fontSize: "var(--beat-label-size)",
          fontWeight: 400,
          lineHeight: "var(--beat-label-line-height)",
        }}
        className={className}
        historyTarget={historyTarget}
        navigationId={navigationId}
        navigationRole="beat-body"
        style={style}
        {...props}
      />
    </BlockFieldWrapper>
  );
}

function emptyPointSnapshot(document: WritingDocument) {
  return document.sections.flatMap((section) =>
    section.points.map<PointSnapshot>((point) => ({
      id: point.id,
      label: point.label,
      sectionId: section.id,
      sectionTitle: section.title,
      text: pointToParagraph(point).text,
    })),
  );
}

function createReviewSnapshot(document: WritingDocument) {
  return document.sections.flatMap((section) =>
    section.points.map<ReviewPointSnapshot>((point) => ({
      beats: point.beats.map((beat) => ({
        id: beat.id,
        label: beat.label,
        text: beat.content,
      })),
      id: point.id,
      label: point.label,
      sectionId: section.id,
      sectionTitle: section.title,
      text: pointToParagraph(point).text,
    })),
  );
}

function createRefreshLabelSnapshot(document: WritingDocument): RefreshLabelsInput["points"] {
  return document.sections.flatMap((section) =>
    section.points.map<RefreshLabelSnapshot>((point) => ({
      beats: point.beats.map((beat) => ({
        id: beat.id,
        label: beat.label,
        text: beat.content,
      })),
      id: point.id,
      label: point.label,
      sectionId: section.id,
      sectionTitle: section.title,
      text: pointToParagraph(point).text,
    })),
  );
}

function refreshLabelSnapshotsMatch(
  left: RefreshLabelsInput["points"],
  right: RefreshLabelsInput["points"],
) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function pointEndDropId(sectionId: string) {
  return `${POINT_END_DROP_PREFIX}${sectionId}`;
}

function beatEndDropId(pointId: string) {
  return `${BEAT_END_DROP_PREFIX}${pointId}`;
}

function sectionGapId(sectionId: string) {
  return `${SECTION_GAP_PREFIX}${sectionId}`;
}

function pointGapId(pointId: string) {
  return `${POINT_GAP_PREFIX}${pointId}`;
}

function beatGapId(beatId: string) {
  return `${BEAT_GAP_PREFIX}${beatId}`;
}

function parseSectionGapId(id: string) {
  return id.startsWith(SECTION_GAP_PREFIX) ? id.slice(SECTION_GAP_PREFIX.length) : null;
}

function parsePointGapId(id: string) {
  return id.startsWith(POINT_GAP_PREFIX) ? id.slice(POINT_GAP_PREFIX.length) : null;
}

function parseBeatGapId(id: string) {
  return id.startsWith(BEAT_GAP_PREFIX) ? id.slice(BEAT_GAP_PREFIX.length) : null;
}

function parsePointEndDropSectionId(id: string) {
  return id.startsWith(POINT_END_DROP_PREFIX) ? id.slice(POINT_END_DROP_PREFIX.length) : null;
}

function parseBeatEndDropPointId(id: string) {
  return id.startsWith(BEAT_END_DROP_PREFIX) ? id.slice(BEAT_END_DROP_PREFIX.length) : null;
}

function findPointLocation(document: WritingDocument, pointId: string) {
  for (const section of document.sections) {
    const pointIndex = section.points.findIndex((point) => point.id === pointId);

    if (pointIndex >= 0) {
      return {
        point: section.points[pointIndex],
        pointIndex,
        section,
      };
    }
  }

  return null;
}

function findBeatLocation(document: WritingDocument, beatId: string) {
  for (const section of document.sections) {
    for (const point of section.points) {
      const beatIndex = point.beats.findIndex((beat) => beat.id === beatId);

      if (beatIndex >= 0) {
        return {
          beat: point.beats[beatIndex],
          beatIndex,
          point,
          section,
        };
      }
    }
  }

  return null;
}

function isPointWithinRect(
  point: { x: number; y: number },
  rect: { top: number; bottom: number; left: number; right: number },
) {
  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}

function getClippingRectForDropTarget(bodyAttr: string | undefined, bodyId: string | undefined) {
  if (!bodyAttr || !bodyId) {
    return null;
  }

  return document
    .querySelector<HTMLElement>(`[${bodyAttr}="${bodyId}"]`)
    ?.getBoundingClientRect();
}

const collisionDetection: CollisionDetection = (args) => {
  const activeKind = args.active.data.current?.kind;
  const droppableContainers = args.droppableContainers.filter((container) => {
    if (activeKind === "section") {
      return (
        container.id === SECTION_END_DROP_ID || String(container.id).startsWith(SECTION_GAP_PREFIX)
      );
    }

    if (activeKind === "point") {
      return (
        String(container.id).startsWith(POINT_GAP_PREFIX) ||
        String(container.id).startsWith(POINT_END_DROP_PREFIX)
      );
    }

    if (activeKind === "beat") {
      return (
        String(container.id).startsWith(BEAT_GAP_PREFIX) ||
        String(container.id).startsWith(BEAT_END_DROP_PREFIX)
      );
    }

    return false;
  });

  if (!args.pointerCoordinates || !activeKind) {
    return [];
  }

  const pointerCoordinates = args.pointerCoordinates;

  const gapCollisions = droppableContainers
    .map((container) => {
      const rect = args.droppableRects.get(container.id);

      if (!rect) {
        return null;
      }

      const clippingRect = getClippingRectForDropTarget(
        container.data.current?.bodyAttr as string | undefined,
        container.data.current?.bodyId as string | undefined,
      );

      if (!clippingRect || !isPointWithinRect(pointerCoordinates, clippingRect)) {
        return null;
      }

      const centerY = (rect.top + rect.bottom) / 2;
      const dy = pointerCoordinates.y - centerY;

      return {
        data: {
          droppableContainer: container,
          value: dy * dy,
        },
        id: container.id,
      };
    })
    .filter((collision): collision is NonNullable<typeof collision> => Boolean(collision))
    .sort((left, right) => left.data.value - right.data.value);

  return gapCollisions;
};

function outlineToDocument(result: OutlineResult, existing: WritingDocument): WritingDocument {
  return {
    ...existing,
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
            labelStatus: "fresh",
          }),
        ),
        title: section.title,
      }),
    ),
    thesis: result.thesis,
    title: result.title,
    tone: result.tone,
    updatedAt: stampNow(),
  };
}

function findReviewSelectionBounds(
  point: WritingDocument["sections"][number]["points"][number],
  beatId: string,
  selectedText: string,
  prefixText: string,
  suffixText: string,
) {
  const paragraph = pointToParagraph(point);
  const targetRange = paragraph.ranges.find((range) => range.beatId === beatId);

  if (!targetRange) {
    return null;
  }

  const beat = point.beats.find((candidate) => candidate.id === beatId);

  if (!beat) {
    return null;
  }

  const matches: Array<{ end: number; start: number }> = [];
  let searchStart = 0;

  while (searchStart <= beat.content.length) {
    const index = beat.content.indexOf(selectedText, searchStart);

    if (index < 0) {
      break;
    }

    matches.push({
      end: index + selectedText.length,
      start: index,
    });
    searchStart = index + 1;
  }

  if (matches.length === 0) {
    return null;
  }

  const exactContextMatches = matches.filter((match) => {
    const candidatePrefix = beat.content.slice(Math.max(0, match.start - prefixText.length), match.start);
    const candidateSuffix = beat.content.slice(match.end, match.end + suffixText.length);
    return candidatePrefix === prefixText && candidateSuffix === suffixText;
  });

  const localBounds =
    exactContextMatches.length === 1
      ? exactContextMatches[0]
      : exactContextMatches.length > 1
        ? null
        : matches.length === 1 && !prefixText && !suffixText
          ? matches[0]
          : null;

  if (!localBounds) {
    return null;
  }

  return {
    end: targetRange.contentStart + localBounds.end,
    start: targetRange.contentStart + localBounds.start,
  };
}

function normalizeSuggestionText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function createToneEditorRow(value = ""): ToneEditorRow {
  return {
    id: createId("tone"),
    value,
  };
}

function createToneEditorRows(values: string[]): ToneEditorRow[] {
  return values.length > 0 ? values.map((value) => createToneEditorRow(value)) : [createToneEditorRow()];
}

function compactToneRowValues(rows: ToneEditorRow[]) {
  return rows.map((row) => row.value.trim()).filter(Boolean);
}

function cleanupToneEditorRows(rows: ToneEditorRow[], options?: { preserveId?: string | null }) {
  const preserveId = options?.preserveId ?? null;
  const cleanedRows = rows
    .map((row) => ({
      ...row,
      value: row.value.trim(),
    }))
    .filter((row) => row.value.length > 0 || row.id === preserveId);

  return cleanedRows.length > 0 ? cleanedRows : [createToneEditorRow()];
}

function startsWithWordishText(value: string) {
  return /^[\s]*[\p{L}\p{N}"'([{]/u.test(value);
}

function hasTerminalSentencePunctuation(value: string) {
  return /[.!?…]["')\]}»”’]*$/u.test(value.trim());
}

function suggestionFitsComment(comment: CommentThread, suggestion: string) {
  const normalizedSuggestion = normalizeSuggestionText(suggestion);

  if (!normalizedSuggestion) {
    return false;
  }

  if (comment.anchor.scope === "sentence") {
    return true;
  }

  const sentenceText = comment.anchor.sentenceText.trim();
  const trailingText = comment.anchor.sentenceText.slice(
    Math.max(0, comment.anchor.end - comment.anchor.sentenceStart),
  );
  const selectedLength = comment.anchor.selectedText.trim().length;

  if (sentenceText && normalizedSuggestion === sentenceText) {
    return false;
  }

  if (
    selectedLength > 0 &&
    sentenceText.length > selectedLength + 20 &&
    normalizedSuggestion.length > Math.max(selectedLength * 3, selectedLength + 60)
  ) {
    return false;
  }

  if (
    trailingText.trim() &&
    hasTerminalSentencePunctuation(normalizedSuggestion) &&
    startsWithWordishText(trailingText)
  ) {
    return false;
  }

  return true;
}

function isWordCharacter(character: string | undefined) {
  return character ? /[\p{L}\p{N}\p{M}'’_-]/u.test(character) : false;
}

function expandSelectionToWordBounds(text: string, start: number, end: number) {
  let nextStart = Math.max(0, Math.min(start, text.length));
  let nextEnd = Math.max(nextStart, Math.min(end, text.length));

  while (nextStart > 0 && isWordCharacter(text[nextStart - 1]) && isWordCharacter(text[nextStart])) {
    nextStart -= 1;
  }

  while (nextEnd < text.length && isWordCharacter(text[nextEnd - 1]) && isWordCharacter(text[nextEnd])) {
    nextEnd += 1;
  }

  return {
    end: nextEnd,
    selectedText: text.slice(nextStart, nextEnd),
    start: nextStart,
  };
}

function DocumentMetaPanel({
  documentId,
  pendingToneFocusRowId,
  thesis,
  title,
  toneEditorRows,
  onToneBlur,
  onThesisChange,
  onToneFocusHandled,
  onTitleBlur,
  onTitleChange,
  onTitleFocus,
  onToneChange,
  onToneDeleteBackward,
  onToneInsert,
}: {
  documentId: string;
  pendingToneFocusRowId: string | null;
  thesis: string;
  title: string;
  toneEditorRows: ToneEditorRow[];
  onToneBlur: (rowId: string) => void;
  onThesisChange: (value: string) => void;
  onToneFocusHandled: () => void;
  onTitleBlur: (value: string) => void;
  onTitleChange: (value: string) => void;
  onTitleFocus: (event: FocusEvent<HTMLTextAreaElement>) => void;
  onToneChange: (rowId: string, value: string) => void;
  onToneDeleteBackward: (rowId: string) => void;
  onToneInsert: (rowId: string) => void;
}) {
  const toneInputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const focusToneRow = useCallback(
    (rowId: string, caretPosition: number | "end" | "start") => {
      const target = toneInputRefs.current[rowId];

      if (!target) {
        return;
      }

      target.focus();

      const nextPosition =
        caretPosition === "start"
          ? 0
          : caretPosition === "end"
            ? target.value.length
            : Math.max(0, Math.min(caretPosition, target.value.length));

      target.setSelectionRange(nextPosition, nextPosition);
    },
    [],
  );

  useEffect(() => {
    if (pendingToneFocusRowId == null) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const target = toneInputRefs.current[pendingToneFocusRowId];

      if (!target) {
        onToneFocusHandled();
        return;
      }

      target.focus();
      const position = target.value.length;
      target.setSelectionRange(position, position);
      onToneFocusHandled();
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [onToneFocusHandled, pendingToneFocusRowId, toneEditorRows]);

  const showTonePlaceholder = toneEditorRows.length === 1 && !toneEditorRows[0]?.value.trim();

  return (
    <section className="px-2 py-8 sm:px-4 sm:py-12">
      <div className="space-y-16">
        <Textarea
          autosize
          className="min-h-0 resize-none px-0 py-2 text-center font-serif tracking-[-0.04em] placeholder:text-[var(--placeholder)]"
          {...getTrackedHistoryAttributes(`document-title:${documentId}`)}
          onBlur={(event) => {
            onTitleBlur(event.currentTarget.value);
          }}
          onChange={(event) => {
            onTitleChange(event.target.value);
          }}
          onFocus={onTitleFocus}
          rows={1}
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: "clamp(2.75rem, 5vw, 4rem)",
            lineHeight: 1.08,
            minHeight: "calc(clamp(2.75rem, 5vw, 4rem) * 1.08 + 1rem)",
          }}
          value={title}
        />

        <div className="space-y-4">
          <div
            className="font-serif italic leading-none tracking-[-0.04em]"
            style={{ fontSize: "clamp(1.8rem, 2.8vw, 2.25rem)" }}
          >
            Thesis
          </div>
          <div className="relative pl-3 sm:pl-4">
            <div className="absolute bottom-0 left-0 top-0 w-[2px] bg-ink" />
            <Textarea
              autosize
              className="min-h-0 resize-none px-0 py-0 font-serif placeholder:text-[var(--placeholder)]"
              {...getTrackedHistoryAttributes(`document-thesis:${documentId}`)}
              onChange={(event) => onThesisChange(event.target.value)}
              placeholder="Concisely state your goal."
              rows={1}
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: "1.5rem",
                lineHeight: 1.2,
                minHeight: "1.8rem",
              }}
              value={thesis}
            />
          </div>
        </div>

        <div className="max-w-[30rem] space-y-6">
          <div
            className="font-serif italic leading-none tracking-[-0.04em]"
            style={{ fontSize: "clamp(1.8rem, 2.8vw, 2.25rem)" }}
          >
            Tone
          </div>
          <div className="space-y-3">
            {toneEditorRows.map((toneRow, index) => (
              <label key={toneRow.id} className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="pt-[0.1em] font-serif leading-none"
                  style={{ fontSize: "1.1rem" }}
                >
                  •
                </span>
                <Textarea
                  autosize
                  className="min-h-0 resize-none border-0 px-0 py-0 font-serif placeholder:text-[var(--placeholder)]"
                  {...getTrackedHistoryAttributes(toneHistoryTarget(documentId, index))}
                  onBlur={() => onToneBlur(toneRow.id)}
                  onChange={(event) => onToneChange(toneRow.id, event.target.value)}
                  onKeyDown={(event) => {
                    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                      const selectionStart = event.currentTarget.selectionStart ?? 0;
                      const selectionEnd = event.currentTarget.selectionEnd ?? selectionStart;
                      const hasSelection = selectionStart !== selectionEnd;

                      if (event.key === "ArrowUp") {
                        const previousRow = toneEditorRows[index - 1];

                        if (previousRow) {
                          event.preventDefault();
                          focusToneRow(previousRow.id, selectionStart);
                        }
                        return;
                      }

                      if (event.key === "ArrowDown") {
                        const nextRow = toneEditorRows[index + 1];

                        if (nextRow) {
                          event.preventDefault();
                          focusToneRow(nextRow.id, selectionStart);
                        }
                        return;
                      }

                      if (event.key === "ArrowLeft" && !hasSelection && selectionStart === 0) {
                        const previousRow = toneEditorRows[index - 1];

                        if (previousRow) {
                          event.preventDefault();
                          focusToneRow(previousRow.id, "end");
                        }
                        return;
                      }

                      if (
                        event.key === "ArrowRight" &&
                        !hasSelection &&
                        selectionEnd === event.currentTarget.value.length
                      ) {
                        const nextRow = toneEditorRows[index + 1];

                        if (nextRow) {
                          event.preventDefault();
                          focusToneRow(nextRow.id, "start");
                        }
                        return;
                      }
                    }

                    if (event.key === "Backspace" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                      if (event.currentTarget.value.length === 0) {
                        event.preventDefault();
                        onToneDeleteBackward(toneRow.id);
                      }
                      return;
                    }

                    if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
                      return;
                    }

                    event.preventDefault();
                    onToneInsert(toneRow.id);
                  }}
                  placeholder={showTonePlaceholder ? "Add a tone" : "Tone"}
                  ref={(node) => {
                    toneInputRefs.current[toneRow.id] = node;
                  }}
                  rows={1}
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize: "1.5rem",
                    lineHeight: 1.2,
                    minHeight: "1.8rem",
                  }}
                  value={toneRow.value}
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function WorkspaceShell({
  activeDocumentId,
}: WorkspaceShellProps) {
  const rewriteSelection = useAction(api.ai.rewriteSelection);
  const reviewDocument = useAction(api.ai.reviewDocument);
  const structureDocument = useAction(api.ai.structureDocument);
  const refreshLabelsAction = useAction(api.ai.refreshLabels);
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const [mode, setMode] = useState<EditorMode>("draft");
  const [selection, setSelection] = useState<ActiveSelection | null>(null);
  const [blockSelection, setBlockSelection] = useState<BlockSelectionState | null>(null);
  const [blockSelectionAnchor, setBlockSelectionAnchor] = useState<BlockReference | null>(null);
  const [selectionInstruction, setSelectionInstruction] = useState("");
  const [activeCommentOverlay, setActiveCommentOverlay] = useState<ActiveCommentOverlay | null>(null);
  const [commentPromptDraft, setCommentPromptDraft] = useState("");
  const [commentPromptState, setCommentPromptState] = useState<CommentPromptState | null>(null);
  const [reviewPromptDraft, setReviewPromptDraft] = useState("");
  const [reviewPromptOpen, setReviewPromptOpen] = useState(false);
  const [structurePreview, setStructurePreview] = useState<StructureResult | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [openBlockMenu, setOpenBlockMenu] = useState<BlockMenuState | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [pendingEditorFocus, setPendingEditorFocus] = useState<PendingEditorFocus | null>(null);
  const [pendingToneFocusRowId, setPendingToneFocusRowId] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [activeDropId, setActiveDropId] = useState<string | null>(null);
  const [selectionHighlightSuppressed, setSelectionHighlightSuppressed] = useState(false);
  const [isNavigating, startNavigation] = useTransition();
  const [isMacPlatform, setIsMacPlatform] = useState(false);
  const [toneEditorRows, setToneEditorRows] = useState<ToneEditorRow[]>(() => createToneEditorRows([]));
  const blockMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const editorScrollAreaRef = useRef<HTMLDivElement | null>(null);
  const editorCanvasRef = useRef<HTMLDivElement | null>(null);
  const selectionComposerRef = useRef<HTMLDivElement | null>(null);
  const commentPopoverRef = useRef<HTMLDivElement | null>(null);
  const toneEditorRowsRef = useRef<ToneEditorRow[]>(toneEditorRows);
  const paragraphCacheRef = useRef(
    new WeakMap<
      WritingDocument["sections"][number]["points"][number],
      ReturnType<typeof pointToParagraph>
    >(),
  );

  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const documents = useWorkspaceStore((state) => state.documents);
  const comments = useWorkspaceStore((state) => state.comments);
  const suggestions = useWorkspaceStore((state) => state.suggestions);
  const updateDocumentMeta = useWorkspaceStore((state) => state.updateDocumentMeta);
  const updateSectionTitle = useWorkspaceStore((state) => state.updateSectionTitle);
  const updatePointLabel = useWorkspaceStore((state) => state.updatePointLabel);
  const updatePointColor = useWorkspaceStore((state) => state.updatePointColor);
  const updateBeat = useWorkspaceStore((state) => state.updateBeat);
  const addSection = useWorkspaceStore((state) => state.addSection);
  const addPoint = useWorkspaceStore((state) => state.addPoint);
  const addBeat = useWorkspaceStore((state) => state.addBeat);
  const insertBeatAfter = useWorkspaceStore((state) => state.insertBeatAfter);
  const insertPointAfter = useWorkspaceStore((state) => state.insertPointAfter);
  const insertSectionAfter = useWorkspaceStore((state) => state.insertSectionAfter);
  const duplicateSections = useWorkspaceStore((state) => state.duplicateSections);
  const duplicatePoints = useWorkspaceStore((state) => state.duplicatePoints);
  const duplicateBeats = useWorkspaceStore((state) => state.duplicateBeats);
  const createSectionVariation = useWorkspaceStore((state) => state.createSectionVariation);
  const createPointVariation = useWorkspaceStore((state) => state.createPointVariation);
  const createBeatVariation = useWorkspaceStore((state) => state.createBeatVariation);
  const removePoint = useWorkspaceStore((state) => state.removePoint);
  const removePoints = useWorkspaceStore((state) => state.removePoints);
  const removeSection = useWorkspaceStore((state) => state.removeSection);
  const removeSections = useWorkspaceStore((state) => state.removeSections);
  const removeBeat = useWorkspaceStore((state) => state.removeBeat);
  const removeBeats = useWorkspaceStore((state) => state.removeBeats);
  const reorderSections = useWorkspaceStore((state) => state.reorderSections);
  const reorderPoints = useWorkspaceStore((state) => state.reorderPoints);
  const reorderBeats = useWorkspaceStore((state) => state.reorderBeats);
  const movePoint = useWorkspaceStore((state) => state.movePoint);
  const movePoints = useWorkspaceStore((state) => state.movePoints);
  const moveBeat = useWorkspaceStore((state) => state.moveBeat);
  const moveBeats = useWorkspaceStore((state) => state.moveBeats);
  const moveSections = useWorkspaceStore((state) => state.moveSections);
  const replaceDocument = useWorkspaceStore((state) => state.replaceDocument);
  const saveComment = useWorkspaceStore((state) => state.saveComment);
  const removeComment = useWorkspaceStore((state) => state.removeComment);
  const resetHistoryMerge = useWorkspaceStore((state) => state.resetHistoryMerge);
  const saveSuggestions = useWorkspaceStore((state) => state.saveSuggestions);
  const acceptSuggestion = useWorkspaceStore((state) => state.acceptSuggestion);
  const applySuggestionAsVariation = useWorkspaceStore((state) => state.applySuggestionAsVariation);
  const pendingHistoryCommentRestore = useWorkspaceStore((state) => state.pendingHistoryCommentRestore);
  const takePendingHistoryCommentRestore = useWorkspaceStore((state) => state.takePendingHistoryCommentRestore);
  const undo = useWorkspaceStore((state) => state.undo);
  const redo = useWorkspaceStore((state) => state.redo);
  const updateDocumentTitle = useWorkspaceStore((state) => state.updateDocumentTitle);
  const canUndo = useWorkspaceStore((state) => state.historyPast.length > 0);
  const canRedo = useWorkspaceStore((state) => state.historyFuture.length > 0);
  const switchSectionVariation = useWorkspaceStore((state) => state.switchSectionVariation);
  const switchPointVariation = useWorkspaceStore((state) => state.switchPointVariation);
  const switchBeatVariation = useWorkspaceStore((state) => state.switchBeatVariation);
  const renameSectionVariation = useWorkspaceStore((state) => state.renameSectionVariation);
  const renamePointVariation = useWorkspaceStore((state) => state.renamePointVariation);
  const renameBeatVariation = useWorkspaceStore((state) => state.renameBeatVariation);
  const duplicateShortcutLabel = isMacPlatform ? "⌘D" : "Ctrl D";

  useEffect(() => {
    if (typeof navigator === "undefined") {
      return;
    }

    const platform =
      ("userAgentData" in navigator
        ? (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
        : undefined) ??
      navigator.platform ??
      navigator.userAgent;
    setIsMacPlatform(/mac/i.test(platform));
  }, []);

  useEffect(() => {
    toneEditorRowsRef.current = toneEditorRows;
  }, [toneEditorRows]);

  const activeDocuments = useMemo(
    () => documents.filter((document) => !document.trashedAt),
    [documents],
  );

  const selectedDocument =
    activeDocuments.find((document) => document.id === activeDocumentId) ??
    activeDocuments[0] ??
    null;
  const activeCommentId = activeCommentOverlay?.commentId ?? null;
  const selectedFolderId = selectedDocument?.folderId ?? null;
  const selectedBlockIds = useMemo(() => new Set(blockSelection?.ids ?? []), [blockSelection]);
  const { runWorkspaceHistoryAction } = useWorkspaceHistoryController({
    editorCanvasRef,
    editorScrollAreaRef,
    onHistoryAction: () => {
      setExportMenuOpen(false);
      setOpenBlockMenu(null);
    },
    redo,
    resetHistoryMerge,
    restoreKey: selectedDocument?.id,
    undo,
  });

  const documentComments = useMemo(
    () =>
      comments.filter(
        (comment) =>
          comment.documentId === selectedDocument?.id &&
          comment.status === "open" &&
          (selectedDocument ? isCommentVisibleInDocument(selectedDocument, comment) : false),
      ),
    [comments, selectedDocument],
  );
  const deferredComments = useDeferredValue(documentComments);
  const documentSuggestions = useMemo(
    () =>
      suggestions.filter(
        (suggestion) =>
          suggestion.documentId === selectedDocument?.id &&
          suggestion.status === "ready" &&
          deferredComments.some((comment) => comment.id === suggestion.commentId),
      ),
    [deferredComments, selectedDocument?.id, suggestions],
  );
  const commentsByPointId = useMemo(
    () =>
      deferredComments.reduce<Record<string, CommentThread[]>>((accumulator, comment) => {
        accumulator[comment.pointId] ??= [];
        accumulator[comment.pointId].push(comment);
        return accumulator;
      }, {}),
    [deferredComments],
  );
  const suggestionsByCommentId = useMemo(
    () =>
      documentSuggestions.reduce<Record<string, typeof documentSuggestions>>((accumulator, suggestion) => {
        accumulator[suggestion.commentId] ??= [];
        accumulator[suggestion.commentId].push(suggestion);
        return accumulator;
      }, {}),
    [documentSuggestions],
  );
  const getCachedParagraph = useCallback(
    (point: WritingDocument["sections"][number]["points"][number]) => {
      const cachedParagraph = paragraphCacheRef.current.get(point);

      if (cachedParagraph) {
        return cachedParagraph;
      }

      const nextParagraph = pointToParagraph(point);
      paragraphCacheRef.current.set(point, nextParagraph);
      return nextParagraph;
    },
    [],
  );

  const finalizeBeatBody = (beatId: string, value: string) => {
    if (!selectedDocument) {
      return;
    }

    const location = findBeatLocation(selectedDocument, beatId);

    if (!location) {
      return;
    }

    const nextContent = ensureClosingPunctuation(value);

    if (nextContent === location.beat.content) {
      return;
    }

    updateBeat(selectedDocument.id, location.section.id, location.point.id, beatId, {
      content: nextContent,
    });
  };

  const finalizeActiveBeatBody = () => {
    const activeElement = document.activeElement;

    if (!(activeElement instanceof HTMLTextAreaElement)) {
      return;
    }

    if (activeElement.dataset.editorBlock !== "beat-body") {
      return;
    }

    const beatId = activeElement.dataset.editorId;

    if (!beatId) {
      return;
    }

    const nextContent = ensureClosingPunctuation(activeElement.value);

    if (activeElement.value !== nextContent) {
      activeElement.value = nextContent;
    }

    finalizeBeatBody(beatId, nextContent);
  };

  const handleModeChange = (nextMode: EditorMode) => {
    finalizeActiveBeatBody();
    resetHistoryMerge();
    setMode(nextMode);
  };

  useEffect(() => {
    if (!hydrated || !selectedDocument || !selectedFolderId) {
      return;
    }

    if (selectedDocument.id !== activeDocumentId) {
      startNavigation(() => {
        router.replace(`/documents/${selectedDocument.id}`);
      });
    }
  }, [
    activeDocumentId,
    hydrated,
    router,
    selectedDocument,
    selectedFolderId,
    startNavigation,
  ]);

  useEffect(() => {
    if (!exportMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!openBlockMenu) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!blockMenuRef.current?.contains(event.target as Node)) {
        setOpenBlockMenu(null);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenBlockMenu(null);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [openBlockMenu]);

  useEffect(() => {
    if (mode !== "polish" && selection) {
      setSelection(null);
      setSelectionInstruction("");
    }
  }, [mode, selection]);

  useEffect(() => {
    if (mode === "polish" && blockSelection) {
      setBlockSelection(null);
      setBlockSelectionAnchor(null);
      setOpenBlockMenu(null);
    }
  }, [blockSelection, mode]);

  useEffect(() => {
    if (
      activeCommentOverlay &&
      !deferredComments.some((comment) => comment.id === activeCommentOverlay.commentId)
    ) {
      setActiveCommentOverlay(null);
    }
  }, [activeCommentOverlay, deferredComments]);

  useEffect(() => {
    if (!pendingHistoryCommentRestore) {
      return;
    }

    setSelection(null);
    setSelectionInstruction("");
    setActiveCommentOverlay({
      commentId: pendingHistoryCommentRestore.commentId,
      overlayLeft: 0,
      overlayTop: 0,
      pointId: pendingHistoryCommentRestore.pointId,
    });
    takePendingHistoryCommentRestore();
  }, [pendingHistoryCommentRestore, takePendingHistoryCommentRestore]);

  useEffect(() => {
    if (!activeCommentId) {
      setCommentPromptDraft("");
      setCommentPromptState(null);
      return;
    }

    setCommentPromptDraft("");
    setCommentPromptState({ commentId: activeCommentId, mode: "retry" });
  }, [activeCommentId]);

  useEffect(() => {
    setBlockSelection(null);
    setBlockSelectionAnchor(null);
    setOpenBlockMenu(null);
  }, [selectedDocument?.id]);

  useEffect(() => {
    if (!selectedDocument) {
      return;
    }

    if (selection) {
      const selectedPoint = findPointRecord(selectedDocument, selection.sectionId, selection.pointId);

      if (!selectedPoint) {
        setSelection(null);
        setSelectionInstruction("");
      } else {
        const paragraphText = pointToParagraph(selectedPoint).text;
        const selectionText = paragraphText
          .slice(selection.start, selection.end)
          .replace(/\s+/g, " ")
          .trim();

        if (
          selection.start < 0 ||
          selection.end > paragraphText.length ||
          selection.start >= selection.end ||
          selectionText !== selection.text
        ) {
          setSelection(null);
          setSelectionInstruction("");
        }
      }
    }

    if (blockSelection) {
      const nextIds = sortIdsByDocumentOrder(selectedDocument, blockSelection.kind, blockSelection.ids);

      if (nextIds.length === 0) {
        setBlockSelection(null);
        setBlockSelectionAnchor(null);
        setOpenBlockMenu(null);
      } else if (!arraysEqual(nextIds, blockSelection.ids)) {
        setBlockSelection({
          ...blockSelection,
          ids: nextIds,
        });
      }
    }

    if (!doesBlockMenuTargetExist(selectedDocument, openBlockMenu)) {
      setOpenBlockMenu(null);
    }
  }, [blockSelection, openBlockMenu, selectedDocument, selection]);

  useEffect(() => {
    if (!selection) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (selectionComposerRef.current?.contains(event.target as Node)) {
        return;
      }

      setSelection(null);
      setSelectionInstruction("");
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [selection]);

  useEffect(() => {
    if (!blockSelection) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (editorCanvasRef.current?.contains(event.target as Node)) {
        return;
      }

      setBlockSelection(null);
      setBlockSelectionAnchor(null);
      setOpenBlockMenu(null);
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBlockSelection(null);
        setBlockSelectionAnchor(null);
        setOpenBlockMenu(null);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [blockSelection]);

  useEffect(() => {
    if (!pendingEditorFocus || !editorCanvasRef.current) {
      return;
    }

    const target = findEditorBlockById(
      editorCanvasRef.current,
      pendingEditorFocus.blockId,
      pendingEditorFocus.role,
    );

    if (!target) {
      return;
    }

    if (editorScrollAreaRef.current) {
      scrollBlockIntoViewIfNeeded(editorScrollAreaRef.current, target);
    }

    focusEditorBlock(target, { preventScroll: true });
    setPendingEditorFocus(null);
  }, [pendingEditorFocus, selectedDocument]);

  useEffect(() => {
    if (!activeCommentOverlay) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (commentPopoverRef.current?.contains(event.target as Node)) {
        return;
      }

      setActiveCommentOverlay(null);
    };

    window.addEventListener("pointerdown", handlePointerDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [activeCommentOverlay]);

  const currentPointSnapshots = useMemo(
    () => (selectedDocument ? emptyPointSnapshot(selectedDocument) : []),
    [selectedDocument],
  );
  const currentReviewPointSnapshots = useMemo(
    () => (selectedDocument ? createReviewSnapshot(selectedDocument) : []),
    [selectedDocument],
  );
  const currentRefreshLabelSnapshots = useMemo(
    () => (selectedDocument ? createRefreshLabelSnapshot(selectedDocument) : []),
    [selectedDocument],
  );

  useEffect(() => {
    if (!selectedDocument) {
      return;
    }

    setToneEditorRows((currentRows) => {
      const compactCurrentRows = compactToneRowValues(currentRows);

      if (arraysEqual(compactCurrentRows, selectedDocument.tone)) {
        return currentRows.length > 0 ? currentRows : createToneEditorRows([]);
      }

      return createToneEditorRows(selectedDocument.tone);
    });
  }, [selectedDocument]);

  const commitToneRows = useCallback(
    (
      nextRows: ToneEditorRow[],
      options?: {
        historyGroupKey?: string;
        historyTarget?: string;
      },
    ) => {
      if (!selectedDocument) {
        return;
      }

      toneEditorRowsRef.current = nextRows;
      setToneEditorRows(nextRows);
      updateDocumentMeta(
        selectedDocument.id,
        {
          tone: compactToneRowValues(nextRows),
        },
        options,
      );
    },
    [selectedDocument, updateDocumentMeta],
  );

  const updateToneRow = useCallback(
    (rowId: string, value: string) => {
      if (!selectedDocument) {
        return;
      }

      const currentRows = toneEditorRowsRef.current.length > 0 ? toneEditorRowsRef.current : createToneEditorRows([]);
      const rowIndex = currentRows.findIndex((row) => row.id === rowId);
      const nextRows = currentRows.map((row) => (row.id === rowId ? { ...row, value } : row));
      commitToneRows(
        nextRows,
        rowIndex >= 0
          ? {
              historyGroupKey: rowId,
              historyTarget: toneHistoryTarget(selectedDocument.id, rowIndex),
            }
          : undefined,
      );
    },
    [commitToneRows, selectedDocument],
  );

  const handleToneInsert = useCallback((rowId: string) => {
    const currentRows = toneEditorRowsRef.current.length > 0 ? toneEditorRowsRef.current : createToneEditorRows([]);
    const targetIndex = currentRows.findIndex((row) => row.id === rowId);

    if (targetIndex < 0) {
      return;
    }

    const targetRow = currentRows[targetIndex];

    if (!targetRow.value.trim()) {
      return;
    }

    const nextRow = createToneEditorRow();
    const nextRows = [...currentRows];
    nextRows.splice(targetIndex + 1, 0, nextRow);
    commitToneRows(nextRows);
    setPendingToneFocusRowId(nextRow.id);
  }, [commitToneRows]);

  const handleToneDeleteBackward = useCallback((rowId: string) => {
    const currentRows = toneEditorRowsRef.current.length > 0 ? toneEditorRowsRef.current : createToneEditorRows([]);

    if (currentRows.length <= 1) {
      return;
    }

    const targetIndex = currentRows.findIndex((row) => row.id === rowId);

    if (targetIndex < 0) {
      return;
    }

    const nextRows = currentRows.filter((row) => row.id !== rowId);
    const focusTarget = nextRows[Math.max(0, targetIndex - 1)] ?? null;

    commitToneRows(nextRows.length > 0 ? nextRows : createToneEditorRows([]));
    setPendingToneFocusRowId(focusTarget?.id ?? null);
  }, [commitToneRows]);

  const handleToneBlur = useCallback(
    (rowId: string) => {
      const nextRows = cleanupToneEditorRows(toneEditorRowsRef.current, {
        preserveId: pendingToneFocusRowId === rowId ? null : pendingToneFocusRowId,
      });
      commitToneRows(nextRows);
    },
    [commitToneRows, pendingToneFocusRowId],
  );

  const exportDocument = (format: "json" | "markdown" | "plain" | "print") => {
    setExportMenuOpen(false);

    if (format === "print") {
      window.print();
      return;
    }

    const extension = format === "plain" ? "txt" : format;
    const fileName = `${selectedDocument.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "draft"}.${extension}`;
    const contents =
      format === "json"
        ? documentToJson(selectedDocument)
        : format === "markdown"
          ? documentToMarkdown(selectedDocument)
          : documentToPlainText(selectedDocument);

    downloadTextFile(
      fileName,
      contents,
      format === "json" ? "application/json;charset=utf-8" : "text/plain;charset=utf-8",
    );
    captureClientEvent("document_exported", { format });
  };

  const clearBlockSelection = () => {
    setBlockSelection(null);
    setBlockSelectionAnchor(null);
    setOpenBlockMenu(null);
  };

  const blurActiveEditableElement = () => {
    const activeElement = document.activeElement;

    if (
      activeElement instanceof HTMLInputElement ||
      activeElement instanceof HTMLTextAreaElement ||
      activeElement instanceof HTMLElement
    ) {
      activeElement.blur();
    }
  };

  const setActiveBlockSelection = (nextSelection: BlockSelectionState | null, anchor: BlockReference | null) => {
    if (!nextSelection || nextSelection.ids.length === 0) {
      clearBlockSelection();
      return;
    }

    blurActiveEditableElement();
    setSelection(null);
    setSelectionInstruction("");
    setActiveCommentOverlay(null);
    setBlockSelection({
      ids: sortIdsByDocumentOrder(selectedDocument, nextSelection.kind, nextSelection.ids),
      kind: nextSelection.kind,
    });
    setBlockSelectionAnchor(anchor);
  };

  const getMenuSelectionIds = (kind: BlockKind, targetId: string) => {
    if (blockSelection?.kind === kind && selectedBlockIds.has(targetId)) {
      return blockSelection.ids;
    }

    return [targetId];
  };

  const getCaretAnchorReference = () => {
    const currentSelection = window.getSelection();
    const anchorNode = currentSelection?.anchorNode;
    const anchorElement =
      anchorNode instanceof HTMLElement
        ? anchorNode
        : anchorNode?.parentElement ?? null;
    const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const editorElement =
      anchorElement?.closest<HTMLElement>(EDITOR_BLOCK_SELECTOR) ??
      activeElement?.closest<HTMLElement>(EDITOR_BLOCK_SELECTOR) ??
      null;

    if (!editorElement || !editorCanvasRef.current?.contains(editorElement)) {
      return null;
    }

    return resolveEditorBlockReference(selectedDocument, editorElement);
  };

  const updateBlockSelection = (
    reference: BlockReference,
    action: "replace" | "toggle" | "range",
    options?: { preserveExistingSelection?: boolean },
  ) => {
    const targetId = getBlockId(reference);

    if (action === "replace") {
      if (
        options?.preserveExistingSelection &&
        blockSelection?.kind === reference.kind &&
        selectedBlockIds.has(targetId)
      ) {
        blurActiveEditableElement();
        setSelection(null);
        setSelectionInstruction("");
        setActiveCommentOverlay(null);
        setBlockSelectionAnchor(reference);
        return;
      }

      setActiveBlockSelection({ ids: [targetId], kind: reference.kind }, reference);
      return;
    }

    if (action === "toggle") {
      if (blockSelection?.kind !== reference.kind) {
        setActiveBlockSelection({ ids: [targetId], kind: reference.kind }, reference);
        return;
      }

      const nextIds = selectedBlockIds.has(targetId)
        ? blockSelection.ids.filter((id) => id !== targetId)
        : [...blockSelection.ids, targetId];

      if (nextIds.length === 0) {
        clearBlockSelection();
        return;
      }

      setActiveBlockSelection({ ids: nextIds, kind: reference.kind }, reference);
      return;
    }

    const rawRangeAnchor = blockSelectionAnchor ?? getCaretAnchorReference();

    if (rawRangeAnchor && isAncestorBlockReference(rawRangeAnchor, reference)) {
      setActiveBlockSelection({ ids: [getBlockId(rawRangeAnchor)], kind: rawRangeAnchor.kind }, rawRangeAnchor);
      return;
    }

    if (rawRangeAnchor) {
      const targetAtAnchorKind = promoteBlockReference(reference, rawRangeAnchor.kind);

      if (targetAtAnchorKind) {
        const nextSelection = resolveRangeSelection(selectedDocument, rawRangeAnchor, targetAtAnchorKind);

        setActiveBlockSelection(
          nextSelection ?? { ids: [getBlockId(rawRangeAnchor)], kind: rawRangeAnchor.kind },
          rawRangeAnchor,
        );
        return;
      }
    }

    const rangeAnchor = promoteBlockReference(rawRangeAnchor, reference.kind);
    const nextSelection = rangeAnchor ? resolveRangeSelection(selectedDocument, rangeAnchor, reference) : null;

    setActiveBlockSelection(nextSelection ?? { ids: [targetId], kind: reference.kind }, rangeAnchor ?? reference);
  };

  const handleBlockHandleClick = (event: ReactMouseEvent<HTMLButtonElement>, reference: BlockReference) => {
    if (event.shiftKey) {
      event.preventDefault();
      setOpenBlockMenu(null);
      updateBlockSelection(reference, "range");
      return;
    }

    if (isToggleSelectionEvent(event)) {
      event.preventDefault();
      setOpenBlockMenu(null);
      updateBlockSelection(reference, "toggle");
      return;
    }

    updateBlockSelection(reference, "replace", { preserveExistingSelection: true });
  };

  const handleBlockTextMouseDownCapture = (event: ReactMouseEvent<HTMLElement>, reference: BlockReference) => {
    if ((event.target as HTMLElement).closest(".block-controls")) {
      return;
    }

    if (event.shiftKey) {
      event.preventDefault();
      setOpenBlockMenu(null);
      updateBlockSelection(reference, "range");
      return;
    }

    if (isToggleSelectionEvent(event)) {
      event.preventDefault();
      setOpenBlockMenu(null);
      updateBlockSelection(reference, "toggle");
      return;
    }

    if (blockSelection) {
      clearBlockSelection();
    }
  };

  const handleDeleteSections = useCallback(
    (sectionIds: string[]) => {
      if (!selectedDocument) {
        return;
      }

      if (sectionIds.length === 1) {
        removeSection(selectedDocument.id, sectionIds[0]);
      } else {
        removeSections(selectedDocument.id, sectionIds);
      }
      clearBlockSelection();
    },
    [removeSection, removeSections, selectedDocument],
  );

  const handleDeletePoints = useCallback(
    (pointIds: string[], fallback: { pointId: string; sectionId: string }) => {
      if (!selectedDocument) {
        return;
      }

      if (pointIds.length === 1) {
        removePoint(selectedDocument.id, fallback.sectionId, fallback.pointId);
      } else {
        removePoints(selectedDocument.id, pointIds);
      }
      clearBlockSelection();
    },
    [removePoint, removePoints, selectedDocument],
  );

  const handleDeleteBeats = useCallback(
    (beatIds: string[], fallback: { beatId: string; pointId: string; sectionId: string }) => {
      if (!selectedDocument) {
        return;
      }

      if (beatIds.length === 1) {
        removeBeat(selectedDocument.id, fallback.sectionId, fallback.pointId, fallback.beatId);
      } else {
        removeBeats(selectedDocument.id, beatIds);
      }
      clearBlockSelection();
    },
    [removeBeat, removeBeats, selectedDocument],
  );

  const focusDuplicatedBlocks = useCallback(
    (kind: BlockKind, ids: string[]) => {
      if (ids.length === 0) {
        return;
      }

      blurActiveEditableElement();
      setSelection(null);
      setSelectionInstruction("");
      setActiveCommentOverlay(null);
      setBlockSelection({ ids, kind });
      setBlockSelectionAnchor(null);
      setPendingEditorFocus({
        blockId: ids[0]!,
        role: kind,
      });
    },
    [],
  );

  const handleDuplicateSections = useCallback(
    (sectionIds: string[]) => {
      if (!selectedDocument) {
        return;
      }

      const duplicatedIds = duplicateSections(selectedDocument.id, sectionIds);

      if (duplicatedIds.length > 0) {
        focusDuplicatedBlocks("section", duplicatedIds);
      }
    },
    [duplicateSections, focusDuplicatedBlocks, selectedDocument],
  );

  const handleDuplicatePoints = useCallback(
    (pointIds: string[]) => {
      if (!selectedDocument) {
        return;
      }

      const duplicatedIds = duplicatePoints(selectedDocument.id, pointIds);

      if (duplicatedIds.length > 0) {
        focusDuplicatedBlocks("point", duplicatedIds);
      }
    },
    [duplicatePoints, focusDuplicatedBlocks, selectedDocument],
  );

  const handleDuplicateBeats = useCallback(
    (beatIds: string[]) => {
      if (!selectedDocument) {
        return;
      }

      const duplicatedIds = duplicateBeats(selectedDocument.id, beatIds);

      if (duplicatedIds.length > 0) {
        focusDuplicatedBlocks("beat", duplicatedIds);
      }
    },
    [duplicateBeats, focusDuplicatedBlocks, selectedDocument],
  );

  useEffect(() => {
    if (!blockSelection) {
      return;
    }

    const handleDeleteKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }

      if (event.key !== "Backspace" && event.key !== "Delete") {
        return;
      }

      if (event.repeat) {
        event.preventDefault();
      }

      const target = event.target;

      if (target instanceof HTMLElement && isEditableElement(target)) {
        return;
      }

      if (blockSelection.kind === "section") {
        event.preventDefault();
        handleDeleteSections(blockSelection.ids);
        return;
      }

      if (blockSelection.kind === "point") {
        const fallbackLocation = findPointLocation(selectedDocument, blockSelection.ids[0] ?? "");

        if (!fallbackLocation) {
          return;
        }

        event.preventDefault();
        handleDeletePoints(blockSelection.ids, {
          pointId: fallbackLocation.point.id,
          sectionId: fallbackLocation.section.id,
        });
        return;
      }

      const fallbackLocation = findBeatLocation(selectedDocument, blockSelection.ids[0] ?? "");

      if (!fallbackLocation) {
        return;
      }

      event.preventDefault();
      handleDeleteBeats(blockSelection.ids, {
        beatId: fallbackLocation.beat.id,
        pointId: fallbackLocation.point.id,
        sectionId: fallbackLocation.section.id,
      });
    };

    window.addEventListener("keydown", handleDeleteKey);

    return () => {
      window.removeEventListener("keydown", handleDeleteKey);
    };
  }, [blockSelection, handleDeleteBeats, handleDeletePoints, handleDeleteSections, selectedDocument]);

  useEffect(() => {
    if (!blockSelection) {
      return;
    }

    const handleDuplicateKey = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || (!event.metaKey && !event.ctrlKey)) {
        return;
      }

      if (event.key.toLowerCase() !== "d") {
        return;
      }

      const target = event.target;

      if (target instanceof HTMLElement && isEditableElement(target)) {
        return;
      }

      event.preventDefault();

      if (blockSelection.kind === "section") {
        handleDuplicateSections(blockSelection.ids);
        return;
      }

      if (blockSelection.kind === "point") {
        handleDuplicatePoints(blockSelection.ids);
        return;
      }

      handleDuplicateBeats(blockSelection.ids);
    };

    window.addEventListener("keydown", handleDuplicateKey);

    return () => {
      window.removeEventListener("keydown", handleDuplicateKey);
    };
  }, [blockSelection, handleDuplicateBeats, handleDuplicatePoints, handleDuplicateSections]);

  if (!hydrated || !selectedDocument || !selectedFolderId) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

  const handleSelectionChange = (nextSelection: ActiveSelection | null) => {
    if (!nextSelection) {
      setSelection(null);
      return;
    }

    setActiveCommentOverlay(null);
    setSelectionInstruction("");
    setSelection(nextSelection);
  };

  const resetCommentPromptComposer = (commentId: string) => {
    setCommentPromptDraft("");
    setCommentPromptState({ commentId, mode: "retry" });
  };

  const openFollowUpComposer = (commentId: string, suggestionId: string) => {
    setCommentPromptDraft("");
    setCommentPromptState({ commentId, mode: "follow-up", suggestionId });
  };

  async function generateSuggestionsForComment(
    comment: CommentThread,
    options?: {
      baseSuggestion?: string;
      customPrompt?: string;
      onSuccess?: () => void;
      source?: "batch" | "follow_up" | "retry" | "selection";
      successMessage?: string;
    },
  ) {
    if (!selectedDocument) {
      return;
    }

    const point = currentPointSnapshots.find((snapshot) => snapshot.id === comment.pointId);
    const selectedPoint = findPointRecord(selectedDocument, comment.sectionId, comment.pointId);

    if (
      !point ||
      !selectedPoint ||
      comment.pointVariationId !== selectedPoint.activeVariationId ||
      comment.sectionVariationId !== getCurrentSectionVariationId(selectedDocument, comment.sectionId)
    ) {
      return;
    }

    const rewriteContext = resolveCommentRewriteContext(selectedPoint, comment.anchor);
    const beatId = comment.anchor.beatIds[0];
    const beat = beatId ? selectedPoint.beats.find((candidate) => candidate.id === beatId) : null;

    if (!beat) {
      return;
    }

    if (!useWorkspaceStore.getState().comments.some((item) => item.id === comment.id)) {
      return;
    }

    saveComment({
      ...comment,
      suggestionStatus: "pending",
    }, { history: false });
    setBusyTask(comment.id);
    try {
      const requestedPointText = point.text;
      const result: RewriteResult = await rewriteSelection({
        anchor: {
          end: comment.anchor.end,
          scope: comment.anchor.scope,
          sentenceEnd: comment.anchor.sentenceEnd,
          sentenceStart: comment.anchor.sentenceStart,
          start: comment.anchor.start,
        },
        baseSuggestion: options?.baseSuggestion,
        beat: {
          id: beat.id,
          label: beat.label,
          text: beat.content,
        },
        customPrompt: options?.customPrompt,
        documentTitle: selectedDocument.title,
        instruction: comment.instruction,
        optionCount: comment.optionCount,
        point,
        rewriteContext: {
          afterSelection: rewriteContext.afterSelection,
          beforeSelection: rewriteContext.beforeSelection,
          sentenceText: rewriteContext.sentenceText,
        },
        selectedText: comment.anchor.selectedText,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });
      const validOptions = result.options
        .map((option) => ({
          content: normalizeSuggestionText(option.content),
        }))
        .filter((option) => suggestionFitsComment(comment, option.content));
      const latestState = useWorkspaceStore.getState();
      const latestComment = latestState.comments.find((item) => item.id === comment.id);
      const latestDocument = latestState.documents.find((document) => document.id === selectedDocument.id);
      const latestPoint = latestDocument
        ? findPointRecord(latestDocument, comment.sectionId, comment.pointId)
        : null;

      if (!latestComment || !latestDocument || !latestPoint) {
        return;
      }

      if (
        latestComment.pointVariationId !== latestPoint.activeVariationId ||
        latestComment.sectionVariationId !== getCurrentSectionVariationId(latestDocument, comment.sectionId)
      ) {
        throw new Error("Comment context changed while suggestions were generating. Retry.");
      }

      if (pointToParagraph(latestPoint).text !== requestedPointText) {
        throw new Error("Comment context changed while suggestions were generating. Retry.");
      }

      saveSuggestions(
        comment.id,
        validOptions.map((option, index) => ({
          commentId: comment.id,
          content: option.content,
          createdAt: stampNow(),
          documentId: selectedDocument.id,
          id: createId("suggestion"),
          index,
          pointId: comment.pointId,
          pointVariationId: comment.pointVariationId,
          sectionId: comment.sectionId,
          sectionVariationId: comment.sectionVariationId,
          status: "ready",
        })),
      );
      captureClientEvent("rewrite_suggestion_generated", { source: options?.source ?? "batch" });
      if (activeCommentId === comment.id) {
        resetCommentPromptComposer(comment.id);
      }
      options?.onSuccess?.();
      if (options?.successMessage) {
        setAiMessage(options.successMessage);
      }
    } catch (error) {
      if (useWorkspaceStore.getState().comments.some((item) => item.id === comment.id)) {
        saveComment({
          ...comment,
          suggestionStatus: "failed",
        }, { history: false });
      }
      setAiMessage(error instanceof Error ? error.message : "Suggestion generation failed.");
    } finally {
      setBusyTask(null);
    }
  }

  const generateSuggestionsForComments = async (comments: CommentThread[]) => {
    for (const comment of comments) {
      await generateSuggestionsForComment(comment, {
        source: "batch",
      });
    }
  };

  const submitCommentPrompt = async (comment: CommentThread, baseSuggestion?: Suggestion | null) => {
    const prompt = commentPromptDraft.trim();

    if (!prompt) {
      return;
    }

    await generateSuggestionsForComment(comment, {
      baseSuggestion: baseSuggestion?.content,
      customPrompt: prompt,
      source: baseSuggestion ? "follow_up" : "retry",
      successMessage: baseSuggestion
        ? "Suggestions refined from the selected option."
        : "Suggestions regenerated with your prompt.",
    });
  };

  const deleteComment = (commentId: string) => {
    removeComment(commentId);
    setActiveCommentOverlay(null);
    setCommentPromptDraft("");
    setCommentPromptState(null);
  };

  const createCommentFromSelection = async () => {
    if (!selection || !selectionInstruction.trim()) {
      return;
    }

    const point = currentPointSnapshots.find((snapshot) => snapshot.id === selection.pointId);
    const selectedPoint = selectedDocument.sections
      .find((section) => section.id === selection.sectionId)
      ?.points.find((candidate) => candidate.id === selection.pointId);

    if (!point || !selectedPoint) {
      return;
    }

    const paragraph = pointToParagraph(selectedPoint);
    const selectedBeatRange =
      paragraph.ranges.find(
        (range) => selection.start >= range.contentStart && selection.end <= range.contentEnd,
      ) ?? null;
    const expandedSelection = expandSelectionToWordBounds(point.text, selection.start, selection.end);
    const anchor =
      selectedBeatRange
        ? {
            end: Math.min(expandedSelection.end, selectedBeatRange.contentEnd),
            selectedText: point.text.slice(
              Math.max(expandedSelection.start, selectedBeatRange.contentStart),
              Math.min(expandedSelection.end, selectedBeatRange.contentEnd),
            ),
            start: Math.max(expandedSelection.start, selectedBeatRange.contentStart),
          }
        : expandedSelection;
    const comment: CommentThread = {
      anchor: {
        ...resolveSelectionAnchor(selectedPoint, anchor.start, anchor.end),
      },
      createdAt: stampNow(),
      diagnosis: "",
      documentId: selectedDocument.id,
      id: createId("comment"),
      instruction: selectionInstruction.trim(),
      optionCount: COMMENT_SUGGESTION_OPTION_COUNT,
      origin: "user",
      pointId: selection.pointId,
      pointVariationId: selectedPoint.activeVariationId,
      sectionId: selection.sectionId,
      sectionVariationId: getCurrentSectionVariationId(selectedDocument, selection.sectionId) ?? undefined,
      status: "open",
      suggestionStatus: "pending",
      updatedAt: stampNow(),
    };

    saveComment(comment, {
      historyCommentRestore: {
        redo: {
          commentId: comment.id,
          pointId: comment.pointId,
        },
        undo: null,
      },
      historySelections: {
        redoSelection: {
          end: comment.anchor.end,
          start: comment.anchor.start,
          target: polishPointHistoryTarget(selectedPoint),
        },
        undoSelection: {
          end: comment.anchor.end,
          start: comment.anchor.start,
          target: polishPointHistoryTarget(selectedPoint),
        },
      },
    });
    captureClientEvent("comment_created", { mode: "polish" });

    await generateSuggestionsForComment(comment, {
      onSuccess: () => {
        setSelectionInstruction("");
        setSelection(null);
        setActiveCommentOverlay(null);
      },
      source: "selection",
    });
  };

  const reviewWholeDocument = async () => {
    const customPrompt = reviewPromptDraft.trim();
    const createdComments: CommentThread[] = [];

    setBusyTask("review");
    try {
      const result: ReviewResult = await reviewDocument({
        customPrompt: customPrompt || undefined,
        documentTitle: selectedDocument.title,
        optionCount: COMMENT_SUGGESTION_OPTION_COUNT,
        points: currentReviewPointSnapshots,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });

      let appliedCommentCount = 0;

      result.comments.forEach((entry) => {
        const selectedPoint = selectedDocument.sections
          .find((section) => section.id === entry.sectionId)
          ?.points.find((candidate) => candidate.id === entry.pointId);

        if (!selectedPoint) {
          return;
        }

        const bounds = findReviewSelectionBounds(
          selectedPoint,
          entry.beatId,
          entry.selectedText,
          entry.prefixText,
          entry.suffixText,
        );

        if (!bounds) {
          return;
        }

        const commentId = createId("comment");
        const timestamp = stampNow();
        const comment: CommentThread = {
          anchor: resolveSelectionAnchor(selectedPoint, bounds.start, bounds.end),
          createdAt: timestamp,
          diagnosis: entry.diagnosis,
          documentId: selectedDocument.id,
          id: commentId,
          instruction: entry.instruction,
          optionCount: COMMENT_SUGGESTION_OPTION_COUNT,
          origin: "ai",
          pointId: entry.pointId,
          pointVariationId: selectedPoint.activeVariationId,
          sectionId: entry.sectionId,
          sectionVariationId: getCurrentSectionVariationId(selectedDocument, entry.sectionId) ?? undefined,
          status: "open",
          suggestionStatus: "pending",
          updatedAt: timestamp,
        };

        saveComment(comment);
        appliedCommentCount += 1;
        createdComments.push(comment);
      });

      setReviewPromptOpen(false);
      if (appliedCommentCount > 0) {
        setAiMessage("AI comments added across the document.");
        captureClientEvent("document_review_generated", {
          customPrompt: customPrompt ? "provided" : "default",
        });
      } else {
        setAiMessage("No beat-level polish comments were generated.");
      }
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Document review failed.");
    } finally {
      setBusyTask(null);
    }

    if (createdComments.length > 0) {
      void generateSuggestionsForComments(createdComments);
    }
  };

  const refineStructure = async () => {
    setBusyTask("structure");
    try {
      const result: StructureResult = await structureDocument({
        documentTitle: selectedDocument.title,
        points: currentPointSnapshots,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });

      setStructurePreview(result);
      setAiMessage("Structure proposal ready to review.");
      captureClientEvent("structure_refined");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Structure refinement failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const applyStructureProposal = () => {
    if (!structurePreview) {
      return;
    }

    replaceDocument(selectedDocument.id, outlineToDocument(structurePreview.proposal, selectedDocument));
    setStructurePreview(null);
  };

  const refreshLabels = async () => {
    const documentId = selectedDocument.id;
    const requestedSnapshots = currentRefreshLabelSnapshots;

    setBusyTask("labels");
    try {
      const result: RefreshLabelsResult = await refreshLabelsAction({
        points: requestedSnapshots,
      });

      const latestDocument = useWorkspaceStore
        .getState()
        .documents.find((document) => document.id === documentId);

      if (!latestDocument) {
        throw new Error("Document no longer exists.");
      }

      if (!refreshLabelSnapshotsMatch(requestedSnapshots, createRefreshLabelSnapshot(latestDocument))) {
        throw new Error("Document changed while labels were refreshing. Retry the refresh.");
      }

      const pointLocationById = new Map(
        latestDocument.sections.flatMap((section) =>
          section.points.map((point) => [point.id, { point, sectionId: section.id }] as const),
        ),
      );

      result.points.forEach((entry) => {
        const location = pointLocationById.get(entry.pointId);

        if (!location) {
          throw new Error(`Point ${entry.pointId} was not found while applying labels.`);
        }

        const beatLabelById = new Map(entry.beats.map((beat) => [beat.beatId, beat.label]));

        updatePointLabel(documentId, location.sectionId, location.point.id, entry.label);
        location.point.beats.forEach((beat) => {
          const nextLabel = beatLabelById.get(beat.id);

          if (!nextLabel) {
            throw new Error(`Beat ${beat.id} was not returned by the label refresh.`);
          }

          updateBeat(documentId, location.sectionId, location.point.id, beat.id, {
            label: nextLabel,
            labelStatus: "fresh",
          });
        });
      });

      setAiMessage("Point and beat labels refreshed.");
      captureClientEvent("labels_refreshed");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Label refresh failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const resetDragState = () => {
    setActiveDrag(null);
    setActiveDropId(null);
    setSelectionHighlightSuppressed(false);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const kind = event.active.data.current?.kind as DragKind | undefined;
    const activeId = String(event.active.id);

    if (!kind) {
      return;
    }

    const reference =
      kind === "section"
        ? { id: activeId, kind: "section" as const, sectionId: activeId }
        : kind === "point"
          ? {
              id: activeId,
              kind: "point" as const,
              pointId: activeId,
              sectionId: String(event.active.data.current?.sectionId ?? ""),
            }
          : {
              beatId: activeId,
              id: activeId,
              kind: "beat" as const,
              pointId: String(event.active.data.current?.pointId ?? ""),
              sectionId: String(event.active.data.current?.sectionId ?? ""),
            };
    const nextSelectedIds =
      blockSelection?.kind === kind && selectedBlockIds.has(activeId)
        ? blockSelection.ids
        : [activeId];

    flushSync(() => {
      if (!(blockSelection?.kind === kind && selectedBlockIds.has(activeId))) {
        setActiveBlockSelection({ ids: [activeId], kind }, reference);
      }

      setSelectionHighlightSuppressed(true);
    });

    setActiveDrag(
      createActiveDragState(activeId, kind, sortIdsByDocumentOrder(selectedDocument, kind, nextSelectedIds)),
    );
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!event.over || !activeDrag) {
      setActiveDropId(null);
      return;
    }

    const overId = String(event.over.id);

    const shouldShowDropIndicator = (() => {
      if (activeDrag.kind === "section") {
        const selectedIds = sortIdsByDocumentOrder(selectedDocument, "section", activeDrag.selectedIds);
        const selectedIdSet = new Set(selectedIds);
        const sectionIds = selectedDocument.sections.map((section) => section.id);
        const targetIndex =
          overId === SECTION_END_DROP_ID
            ? selectedDocument.sections.length - selectedIds.length
            : (() => {
                const targetSectionId = parseSectionGapId(overId);

                if (!targetSectionId) {
                  return null;
                }

                const rawTargetIndex = sectionIds.findIndex((sectionId) => sectionId === targetSectionId);

                if (rawTargetIndex < 0) {
                  return null;
                }

                return rawTargetIndex - countSelectedBeforeIndex(sectionIds, selectedIdSet, rawTargetIndex);
              })();

        return targetIndex != null && wouldMoveSelectedIdsChangeOrder(sectionIds, selectedIds, targetIndex);
      }

      if (activeDrag.kind === "point") {
        const selectedIds = sortIdsByDocumentOrder(selectedDocument, "point", activeDrag.selectedIds);
        const selectedIdSet = new Set(selectedIds);
        const overPointId = parsePointGapId(overId);
        const overLocation = overPointId ? findPointLocation(selectedDocument, overPointId) : null;
        const targetSectionId = overLocation?.section.id ?? parsePointEndDropSectionId(overId);

        if (!targetSectionId) {
          return false;
        }

        const targetSection = selectedDocument.sections.find((section) => section.id === targetSectionId);

        if (!targetSection) {
          return false;
        }

        const targetIndex =
          (overLocation ? overLocation.pointIndex : targetSection.points.length) -
          countSelectedBeforeIndex(
            targetSection.points.map((point) => point.id),
            selectedIdSet,
            overLocation ? overLocation.pointIndex : targetSection.points.length,
          );

        const selectedLocations = selectedIds
          .map((pointId) => findPointLocation(selectedDocument, pointId))
          .filter((location): location is NonNullable<typeof location> => Boolean(location));

        if (selectedLocations.length !== selectedIds.length) {
          return false;
        }

        if (!selectedLocations.every((location) => location.section.id === targetSectionId)) {
          return true;
        }

        return wouldMoveSelectedIdsChangeOrder(
          targetSection.points.map((point) => point.id),
          selectedIds,
          targetIndex,
        );
      }

      const selectedIds = sortIdsByDocumentOrder(selectedDocument, "beat", activeDrag.selectedIds);
      const selectedIdSet = new Set(selectedIds);
      const overBeatId = parseBeatGapId(overId);
      const overLocation = overBeatId ? findBeatLocation(selectedDocument, overBeatId) : null;
      const targetPointId = overLocation?.point.id ?? parseBeatEndDropPointId(overId);

      if (!targetPointId) {
        return false;
      }

      const targetPointLocation =
        overLocation ??
        selectedDocument.sections
          .flatMap((section) => section.points.map((point) => ({ point, section })))
          .find((entry) => entry.point.id === targetPointId);

      if (!targetPointLocation) {
        return false;
      }

      const targetIndex =
        (overLocation ? overLocation.beatIndex : targetPointLocation.point.beats.length) -
        countSelectedBeforeIndex(
          targetPointLocation.point.beats.map((beat) => beat.id),
          selectedIdSet,
          overLocation ? overLocation.beatIndex : targetPointLocation.point.beats.length,
        );

      const selectedLocations = selectedIds
        .map((beatId) => findBeatLocation(selectedDocument, beatId))
        .filter((location): location is NonNullable<typeof location> => Boolean(location));

      if (selectedLocations.length !== selectedIds.length) {
        return false;
      }

      if (!selectedLocations.every((location) => location.point.id === targetPointId)) {
        return true;
      }

      return wouldMoveSelectedIdsChangeOrder(
        targetPointLocation.point.beats.map((beat) => beat.id),
        selectedIds,
        targetIndex,
      );
    })();

    setActiveDropId(shouldShowDropIndicator ? overId : null);
  };

  const handleDragCancel = () => {
    resetDragState();
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const overId = event.over ? String(event.over.id) : null;
    const drag = activeDrag;

    resetDragState();

    if (!drag || !overId) {
      return;
    }

    if (drag.kind === "section") {
      const selectedIds = sortIdsByDocumentOrder(selectedDocument, "section", drag.selectedIds);
      const selectedIdSet = new Set(selectedIds);
      const sectionIds = selectedDocument.sections.map((section) => section.id);

      const targetIndex =
        overId === SECTION_END_DROP_ID
          ? selectedDocument.sections.length - selectedIds.length
          : (() => {
              const targetSectionId = parseSectionGapId(overId);

              if (!targetSectionId) {
                return null;
              }

              const rawTargetIndex = sectionIds.findIndex((sectionId) => sectionId === targetSectionId);

              if (rawTargetIndex < 0) {
                return null;
              }

              return rawTargetIndex - countSelectedBeforeIndex(sectionIds, selectedIdSet, rawTargetIndex);
            })();

      if (targetIndex == null) {
        return;
      }

      if (selectedIds.length === 1) {
        const activeIndex = sectionIds.findIndex((sectionId) => sectionId === selectedIds[0]);
        const overIndex = Math.min(targetIndex, selectedDocument.sections.length - 1);

        if (activeIndex >= 0 && activeIndex !== overIndex) {
          reorderSections(selectedDocument.id, activeIndex, overIndex);
        }

        return;
      }

      moveSections(selectedDocument.id, selectedIds, targetIndex);
      return;
    }

    if (drag.kind === "point") {
      const selectedIds = sortIdsByDocumentOrder(selectedDocument, "point", drag.selectedIds);
      const selectedIdSet = new Set(selectedIds);

      const overPointId = parsePointGapId(overId);
      const overLocation = overPointId ? findPointLocation(selectedDocument, overPointId) : null;
      const targetSectionId = overLocation?.section.id ?? parsePointEndDropSectionId(overId);

      if (!targetSectionId) {
        return;
      }

      const targetSection = selectedDocument.sections.find((section) => section.id === targetSectionId);

      if (!targetSection) {
        return;
      }

      const targetIndex =
        (overLocation ? overLocation.pointIndex : targetSection.points.length) -
        countSelectedBeforeIndex(
          targetSection.points.map((point) => point.id),
          selectedIdSet,
          overLocation ? overLocation.pointIndex : targetSection.points.length,
        );

      if (selectedIds.length === 1) {
        const activeLocation = findPointLocation(selectedDocument, selectedIds[0]);

        if (!activeLocation) {
          return;
        }

        if (activeLocation.section.id === targetSectionId) {
          const reorderIndex = Math.min(targetIndex, targetSection.points.length - 1);

          if (activeLocation.pointIndex !== reorderIndex) {
            reorderPoints(selectedDocument.id, activeLocation.section.id, activeLocation.pointIndex, reorderIndex);
          }

          return;
        }

        movePoint(
          selectedDocument.id,
          activeLocation.section.id,
          targetSectionId,
          activeLocation.point.id,
          targetIndex,
        );

        return;
      }

      movePoints(selectedDocument.id, selectedIds, targetSectionId, targetIndex);

      return;
    }

    const selectedIds = sortIdsByDocumentOrder(selectedDocument, "beat", drag.selectedIds);
    const selectedIdSet = new Set(selectedIds);

    const overBeatId = parseBeatGapId(overId);
    const overLocation = overBeatId ? findBeatLocation(selectedDocument, overBeatId) : null;
    const targetPointId = overLocation?.point.id ?? parseBeatEndDropPointId(overId);

    if (!targetPointId) {
      return;
    }

    const targetPointLocation =
      overLocation ??
      selectedDocument.sections
        .flatMap((section) => section.points.map((point) => ({ point, section })))
        .find((entry) => entry.point.id === targetPointId);

    if (!targetPointLocation) {
      return;
    }

    const targetIndex =
      (overLocation ? overLocation.beatIndex : targetPointLocation.point.beats.length) -
      countSelectedBeforeIndex(
        targetPointLocation.point.beats.map((beat) => beat.id),
        selectedIdSet,
        overLocation ? overLocation.beatIndex : targetPointLocation.point.beats.length,
      );

    if (selectedIds.length === 1) {
      const activeLocation = findBeatLocation(selectedDocument, selectedIds[0]);

      if (!activeLocation) {
        return;
      }

      if (activeLocation.point.id === targetPointLocation.point.id) {
        const reorderIndex = Math.min(targetIndex, targetPointLocation.point.beats.length - 1);

        if (activeLocation.beatIndex !== reorderIndex) {
          reorderBeats(
            selectedDocument.id,
            activeLocation.section.id,
            activeLocation.point.id,
            activeLocation.beatIndex,
            reorderIndex,
          );
        }

        return;
      }

      moveBeat(
        selectedDocument.id,
        activeLocation.section.id,
        activeLocation.point.id,
        targetPointLocation.section.id,
        targetPointLocation.point.id,
        activeLocation.beat.id,
        targetIndex,
      );

      return;
    }

    moveBeats(selectedDocument.id, selectedIds, targetPointLocation.point.id, targetIndex);
  };

  const moveStructuredEditorFocus = (currentTarget: HTMLElement, direction: -1 | 1) => {
    const editorCanvas = editorCanvasRef.current;

    if (!editorCanvas) {
      return false;
    }

    const blocks = Array.from(editorCanvas.querySelectorAll<HTMLElement>(EDITOR_BLOCK_SELECTOR)).filter(
      isVisibleEditorBlock,
    );
    const currentIndex = blocks.indexOf(currentTarget);

    if (currentIndex < 0) {
      return false;
    }

    const nextBlock = blocks[currentIndex + direction];

    if (!nextBlock) {
      return false;
    }

    focusEditorBlock(nextBlock);
    return true;
  };

  const toggleBlockMenu = (menu: BlockMenuState) => {
    setOpenBlockMenu((current) =>
      current && blockMenuKey(current) === blockMenuKey(menu) ? null : menu,
    );
  };

  const handleAddSection = (sectionId?: string) => {
    const nextSectionId = sectionId
      ? insertSectionAfter(selectedDocument.id, sectionId)
      : addSection(selectedDocument.id);

    if (!nextSectionId) {
      return;
    }

    setPendingEditorFocus({
      blockId: nextSectionId,
      role: "section",
    });
  };

  const handleAddPoint = (sectionId: string, pointId?: string) => {
    const nextPointId = pointId
      ? insertPointAfter(selectedDocument.id, sectionId, pointId)
      : addPoint(selectedDocument.id, sectionId);

    if (!nextPointId) {
      return;
    }

    setPendingEditorFocus({
      blockId: nextPointId,
      role: "point",
    });
  };

  const handleAddBeat = (sectionId: string, pointId: string, beatId?: string) => {
    const nextBeatId = beatId
      ? insertBeatAfter(selectedDocument.id, sectionId, pointId, beatId)
      : addBeat(selectedDocument.id, sectionId, pointId);

    if (!nextBeatId) {
      return;
    }

    setPendingEditorFocus({
      blockId: nextBeatId,
      role: "beat",
    });
  };

  const findStructuredEditorFocusAfterRemoval = (
    currentTarget: HTMLElement,
    excludedBlockId: string,
  ): PendingEditorFocus | null => {
    const editorCanvas = editorCanvasRef.current;

    if (!editorCanvas) {
      return null;
    }

    const blocks = Array.from(editorCanvas.querySelectorAll<HTMLElement>(EDITOR_BLOCK_SELECTOR)).filter(
      isVisibleEditorBlock,
    );
    const currentIndex = blocks.indexOf(currentTarget);

    if (currentIndex < 0) {
      return null;
    }

    const nextBlock =
      blocks.slice(currentIndex + 1).find((block) => block.dataset.editorId !== excludedBlockId) ??
      blocks
        .slice(0, currentIndex)
        .reverse()
        .find((block) => block.dataset.editorId !== excludedBlockId);

    if (!nextBlock || !nextBlock.dataset.editorId || !isEditorBlockRole(nextBlock.dataset.editorBlock)) {
      return null;
    }

    return {
      blockId: nextBlock.dataset.editorId,
      role: nextBlock.dataset.editorBlock,
    };
  };

  const handleStructuredEditorTab = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (moveStructuredEditorFocus(event.currentTarget, event.shiftKey ? -1 : 1)) {
      event.preventDefault();
    }
  };

  const handleStructuredEditorEnter = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    if (moveStructuredEditorFocus(event.currentTarget, 1)) {
      event.preventDefault();
    }
  };

  const handleBeatBodyEnter = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
    sectionId: string,
    pointId: string,
    beatId: string,
  ) => {
    if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    event.preventDefault();
    const nextBeatId = insertBeatAfter(selectedDocument.id, sectionId, pointId, beatId);

    if (!nextBeatId) {
      return;
    }

    setPendingEditorFocus({
      blockId: nextBeatId,
      role: "beat",
    });
  };

  const handleEmptyBeatDelete = (
    event: ReactKeyboardEvent<HTMLElement>,
    sectionId: string,
    pointId: string,
    beat: { content: string; id: string; label?: string },
  ) => {
    if ((event.key !== "Backspace" && event.key !== "Delete") || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    const isBeatEmpty = !beat.label?.trim() && !beat.content.trim();

    if (!isBeatEmpty) {
      return;
    }

    event.preventDefault();
    const nextFocusTarget = findStructuredEditorFocusAfterRemoval(event.currentTarget, beat.id);
    const removed = removeBeat(selectedDocument.id, sectionId, pointId, beat.id);

    if (removed && nextFocusTarget) {
      setPendingEditorFocus(nextFocusTarget);
    }
  };

  const renderEditorCanvas = () => {
    if (mode === "polish") {
      return (
        <div className="space-y-8">
          {selectedDocument.sections.map((section) => (
            <section key={section.id}>
              <div aria-hidden="true" className="py-8">
                <div className="border-t border-line" />
              </div>
              <div>
                <SectionLabelField
                  historyTarget={sectionHistoryTarget(section)}
                  mode={mode}
                  navigationId={section.id}
                  onChange={(event) =>
                    updateSectionTitle(selectedDocument.id, section.id, event.target.value)
                  }
                  placeholder="Untitled section"
                  value={section.title}
                />
              </div>
              <div className="pt-6 space-y-4">
                {section.points.map((point) => {
                  const paragraph = getCachedParagraph(point);
                  const pointComments = commentsByPointId[point.id] ?? [];
                  const activePointComment =
                    pointComments.find((comment) => comment.id === activeCommentOverlay?.commentId) ?? null;

                  return (
                    <div key={point.id}>
                      <div className="relative">
                        <PolishPointEditor
                          activeDraftSelection={
                            selection?.pointId === point.id
                              ? {
                                  end: selection.end,
                                  start: selection.start,
                                }
                              : null
                          }
                          activeCommentId={activeCommentOverlay?.commentId ?? null}
                          beatRanges={paragraph.ranges}
                          comments={pointComments.map((comment) => ({
                            end: comment.anchor.end,
                            highlightTone:
                              comment.suggestionStatus === "pending"
                                ? "orange"
                                : comment.suggestionStatus === "ready"
                                  ? "green"
                                  : "neutral",
                            id: comment.id,
                            start: comment.anchor.start,
                          }))}
                          onBeatChange={({ beatId, content }) => {
                            updateBeat(selectedDocument.id, section.id, point.id, beatId, {
                              content,
                            });
                          }}
                          onActiveCommentPositionChange={(position) => {
                            if (!position) {
                              return;
                            }

                            setActiveCommentOverlay((current) =>
                              current && current.commentId === position.commentId
                                ? current.overlayLeft === position.overlayLeft &&
                                  current.overlayTop === position.overlayTop
                                  ? current
                                  : {
                                      ...current,
                                      overlayLeft: position.overlayLeft,
                                      overlayTop: position.overlayTop,
                                    }
                                : current,
                            );
                          }}
                          onCommentClick={({ commentId, overlayLeft, overlayTop, pointId }) => {
                            setSelection(null);
                            setSelectionInstruction("");
                            setActiveCommentOverlay((current) =>
                              current?.commentId === commentId
                                ? null
                                : {
                                    commentId,
                                    overlayLeft,
                                    overlayTop,
                                    pointId,
                                  },
                            );
                          }}
                          onSelectionChange={handleSelectionChange}
                          historyTarget={polishPointHistoryTarget(point)}
                          pointId={point.id}
                          sectionId={section.id}
                          text={paragraph.text}
                        />
                        {selection?.pointId === point.id ? (
                          <div
                            ref={selectionComposerRef}
                            className="absolute z-10 w-[min(320px,calc(100%-2rem))] border border-line bg-paper p-3 shadow-[0_14px_32px_rgba(15,23,42,0.08)]"
                            style={{
                              left: `${selection.overlayLeft}px`,
                              top: `${selection.overlayTop}px`,
                            }}
                          >
                            <div className="space-y-3">
                              <Textarea
                                className="h-28 min-h-0 resize-none overflow-y-auto"
                                onChange={(event) => setSelectionInstruction(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Escape") {
                                    event.preventDefault();
                                    setSelectionInstruction("");
                                    setSelection(null);
                                    return;
                                  }

                                  if (event.key === "Enter" && !event.shiftKey) {
                                    event.preventDefault();
                                    void createCommentFromSelection();
                                  }
                                }}
                                placeholder="Make this sharper. Less abstract. Tie it back to the thesis."
                                value={selectionInstruction}
                              />
                              <div className="flex justify-end">
                                <Button
                                  disabled={!selectionInstruction.trim() || busyTask !== null}
                                  onClick={() => void createCommentFromSelection()}
                                  type="button"
                                  variant="ink"
                                >
                                  {busyTask ? "Generating..." : "Enter"}
                                </Button>
                              </div>
                            </div>
                          </div>
                        ) : null}
                        {activePointComment && activeCommentOverlay?.pointId === point.id ? (
                          <div
                            ref={commentPopoverRef}
                            className="absolute z-10 w-[min(640px,calc(100%-2rem))] border border-line bg-paper-2 p-4 shadow-[0_14px_32px_rgba(15,23,42,0.08)]"
                            style={{
                              left: `${activeCommentOverlay.overlayLeft}px`,
                              top: `${activeCommentOverlay.overlayTop}px`,
                            }}
                          >
                            {(() => {
                              const comment = activePointComment;
                              const commentSuggestions = [...(suggestionsByCommentId[comment.id] ?? [])].sort(
                                (left, right) => left.index - right.index,
                              );
                              const activePrompt =
                                commentPromptState?.commentId === comment.id
                                  ? commentPromptState
                                  : { commentId: comment.id, mode: "retry" as const };
                              const followUpSuggestion =
                                activePrompt.mode === "follow-up"
                                  ? commentSuggestions.find((suggestion) => suggestion.id === activePrompt.suggestionId) ?? null
                                  : null;

                              return (
                                <article>
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="text-sm leading-7 text-muted">{comment.instruction}</div>
                                    <Button
                                      className="h-8 shrink-0 border border-rose-200 px-2 text-[11px] text-rose-700 hover:bg-rose-50"
                                      onClick={() => deleteComment(comment.id)}
                                      type="button"
                                      variant="ghost"
                                    >
                                      Delete
                                    </Button>
                                  </div>

                                  <div className="mt-4 space-y-3">
                                    {commentSuggestions.length ? (
                                      commentSuggestions.map((suggestion) => (
                                        <div
                                          key={suggestion.id}
                                          className="group relative border border-line bg-paper p-3 pr-16"
                                        >
                                          <div className="font-ui text-[18px] leading-8">
                                            {suggestion.content}
                                          </div>
                                          <div className="absolute right-3 bottom-3 flex flex-col gap-2 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                                            <Button
                                              aria-label="Apply suggestion as variation"
                                              className="h-9 w-9 px-0"
                                              onClick={() => {
                                                applySuggestionAsVariation(suggestion.id);
                                                setAiMessage("Suggestion applied in a new variation.");
                                              }}
                                              type="button"
                                              variant="soft"
                                            >
                                              <Plus className="size-4" />
                                            </Button>
                                            <Button
                                              aria-label="Follow up on suggestion"
                                              className="h-9 w-9 px-0"
                                              onClick={() => openFollowUpComposer(comment.id, suggestion.id)}
                                              type="button"
                                              variant="soft"
                                            >
                                              <WandSparkles className="size-4" />
                                            </Button>
                                            <Button
                                              aria-label="Accept suggestion"
                                              className="h-9 w-9 px-0"
                                              onClick={() => acceptSuggestion(suggestion.id)}
                                              type="button"
                                              variant="ink"
                                            >
                                              <Check className="size-4" />
                                            </Button>
                                          </div>
                                        </div>
                                      ))
                                    ) : (
                                      <Button
                                        disabled={comment.suggestionStatus === "pending" || busyTask === comment.id}
                                        onClick={() => void generateSuggestionsForComment(comment)}
                                        type="button"
                                        variant="soft"
                                      >
                                        {comment.suggestionStatus === "pending"
                                          ? "Generating suggestions..."
                                          : "Generate suggestions"}
                                      </Button>
                                    )}
                                  </div>

                                  <div className="mt-4 border border-line bg-paper px-3 py-3">
                                    <div className="flex items-start justify-between gap-3">
                                      <div>
                                        <div className="text-[11px] text-muted">
                                          {followUpSuggestion ? "Follow-up prompt" : "Retry prompt"}
                                        </div>
                                        <div className="mt-1 text-sm leading-6 text-muted">
                                          {followUpSuggestion
                                            ? "Refine the selected option with a follow-up instruction."
                                            : "Add a new prompt to regenerate another set of options."}
                                        </div>
                                      </div>
                                      {followUpSuggestion ? (
                                        <Button
                                          className="h-8 px-2 text-[11px]"
                                          onClick={() => resetCommentPromptComposer(comment.id)}
                                          type="button"
                                          variant="ghost"
                                        >
                                          Cancel
                                        </Button>
                                      ) : null}
                                    </div>
                                    <Textarea
                                      autosize
                                      className="mt-3 min-h-[84px] border border-line bg-paper-2 px-3 py-2"
                                      disabled={busyTask === comment.id}
                                      onChange={(event) => setCommentPromptDraft(event.target.value)}
                                      onKeyDown={(event) => {
                                        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                                          event.preventDefault();
                                          void submitCommentPrompt(comment, followUpSuggestion);
                                        }
                                      }}
                                      placeholder={
                                        followUpSuggestion
                                          ? "Keep the opening rhythm, but make the turn more concrete and less defensive."
                                          : "Try a more direct version. Sharpen the claim. Cut the hedge."
                                      }
                                      value={commentPromptDraft}
                                    />
                                    <div className="mt-3 flex items-center justify-between gap-3">
                                      <div className="text-[11px] text-muted">
                                        Cmd/Ctrl + Enter to submit
                                      </div>
                                      <Button
                                        disabled={!commentPromptDraft.trim() || busyTask === comment.id}
                                        onClick={() => void submitCommentPrompt(comment, followUpSuggestion)}
                                        type="button"
                                        variant="ink"
                                      >
                                        {busyTask === comment.id
                                          ? "Generating..."
                                          : followUpSuggestion
                                            ? "Refine option"
                                            : commentSuggestions.length
                                              ? "Retry with prompt"
                                              : "Generate with prompt"}
                                      </Button>
                                    </div>
                                  </div>
                                </article>
                              );
                            })()}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      );
    }

    if (selectedDocument.sections.length === 0) {
      return (
        <div className="border border-dashed border-line bg-paper-2 px-5 py-6">
          <div className="text-[11px] text-muted">No sections</div>
          <div className="mt-3 flex justify-start">
            <Button onClick={() => handleAddSection()} type="button" variant="soft">
              Add section
            </Button>
          </div>
        </div>
      );
    }

    return (
      <DndContext
        collisionDetection={collisionDetection}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragStart={handleDragStart}
        sensors={sensors}
      >
        <SortableContext
          items={selectedDocument.sections.map((section) => section.id)}
          strategy={verticalListSortingStrategy}
        >
          <div
          className={cn("editor-canvas", activeDrag && "is-dragging")}
          data-block-menu-open={openBlockMenu ? "true" : undefined}
          {...{ [DOCUMENT_SECTIONS_BODY_ATTR]: "document" }}
        >
          {selectedDocument.sections.map((section, sectionIndex) => {
            const sectionReference: BlockReference = { id: section.id, kind: "section", sectionId: section.id };
            const sectionSelected = blockSelection?.kind === "section" && selectedBlockIds.has(section.id);
            const sectionSelectionVisible = sectionSelected && !selectionHighlightSuppressed;
            const sectionMenuIds = getMenuSelectionIds("section", section.id);

            return (
            <div key={section.id}>
              <DroppableZone
                data={{ bodyAttr: DOCUMENT_SECTIONS_BODY_ATTR, bodyId: "document" }}
                id={sectionGapId(section.id)}
              >
                <div aria-hidden="true" className={cn("relative", mode === "outline" ? "py-2" : "py-8")}>
                  {mode === "outline" && sectionIndex > 0 ? null : <div className="border-t border-line" />}
                  {activeDrag?.kind === "section" && activeDropId === sectionGapId(section.id) ? (
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]" />
                  ) : null}
                </div>
              </DroppableZone>
              <SortableBlock
                className={cn(
                  "section-block bg-transparent",
                  sectionSelectionVisible && "selected-structured-block",
                )}
                data={{ kind: "section" }}
                id={section.id}
              >
                  {({ attributes, listeners }) => (
                    <section>
                      <div className="section-label-row relative">
                        <div
                          className="section-label-anchor relative"
                          onMouseDownCapture={(event) => handleBlockTextMouseDownCapture(event, sectionReference)}
                        >
                          <BlockControls
                            addLabel="Add section"
                            containerRef={
                              openBlockMenu?.kind === "section" && openBlockMenu.sectionId === section.id
                                ? blockMenuRef
                                : undefined
                            }
                            dragging={Boolean(activeDrag)}
                            dragHandleProps={{ attributes, listeners }}
                            menu={
                              <div className="divide-y divide-line">
                                <MenuItemButton
                                  onClick={() => {
                                    createSectionVariation(selectedDocument.id, section.id);
                                    setOpenBlockMenu(null);
                                  }}
                                >
                                  New variation
                                </MenuItemButton>
                                <MenuItemButton onClick={() => handleDuplicateSections(sectionMenuIds)} shortcut={duplicateShortcutLabel}>
                                  Duplicate
                                </MenuItemButton>
                                <MenuItemButton destructive onClick={() => handleDeleteSections(sectionMenuIds)} shortcut="Del">
                                  Delete
                                </MenuItemButton>
                              </div>
                            }
                            menuOpen={
                              openBlockMenu?.kind === "section" && openBlockMenu.sectionId === section.id
                            }
                            onAdd={() => handleAddSection(section.id)}
                            onMenuToggle={(event) => {
                              handleBlockHandleClick(event, sectionReference);
                              if (!event.shiftKey && !isToggleSelectionEvent(event)) {
                                toggleBlockMenu({ kind: "section", sectionId: section.id });
                              }
                            }}
                            selected={sectionSelectionVisible}
                            scopeClass="section-controls"
                          />
                          <VariationTabs
                            activeVariationId={section.activeVariationId}
                            onRename={(variationId, name) =>
                              renameSectionVariation(selectedDocument.id, section.id, variationId, name)
                            }
                            onSwitch={(variationId) =>
                              switchSectionVariation(selectedDocument.id, section.id, variationId)
                            }
                            variants={section.variations.map((variation) => ({
                              id: variation.id,
                              name: variation.name,
                            }))}
                          />
                          <SectionLabelField
                            historyTarget={sectionHistoryTarget(section)}
                            mode={mode}
                            navigationId={section.id}
                            onKeyDown={(event) => {
                              handleStructuredEditorEnter(event);
                              handleStructuredEditorTab(event);
                            }}
                            onChange={(event) =>
                              updateSectionTitle(selectedDocument.id, section.id, event.target.value)
                            }
                            placeholder="Untitled section"
                            value={section.title}
                          />
                        </div>
                      </div>

                      <div
                        {...{ [SECTION_POINTS_BODY_ATTR]: section.id }}
                        className={cn(mode === "outline" ? "pt-0" : "pt-6")}
                      >
                        <SortableContext
                          items={section.points.map((point) => point.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          {section.points.length === 0 ? (
                            <DroppableZone
                              className="relative"
                                data={{ bodyAttr: SECTION_POINTS_BODY_ATTR, bodyId: section.id }}
                                id={pointEndDropId(section.id)}
                              >
                              <div className="relative min-h-6 py-1">
                                {activeDrag?.kind === "point" && activeDropId === pointEndDropId(section.id) ? (
                                  <div
                                    className={cn(
                                      "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                      getDropLineInsetClass("point", mode),
                                    )}
                                  />
                                ) : null}
                              </div>
                            </DroppableZone>
                          ) : (
                            <>
                              {section.points.map((point, pointIndex) => {
                                const pointReference: BlockReference = {
                                  id: point.id,
                                  kind: "point",
                                  pointId: point.id,
                                  sectionId: section.id,
                                };
                                const pointSelected = blockSelection?.kind === "point" && selectedBlockIds.has(point.id);
                                const pointSelectionVisible = pointSelected && !selectionHighlightSuppressed;
                                const pointMenuIds = getMenuSelectionIds("point", point.id);

                                return (
                        <div key={point.id}>
                          <DroppableZone
                            className="relative h-2 -my-1"
                            data={{ bodyAttr: SECTION_POINTS_BODY_ATTR, bodyId: section.id }}
                            id={pointGapId(point.id)}
                          >
                            {activeDrag?.kind === "point" && activeDropId === pointGapId(point.id) ? (
                              <div
                                className={cn(
                                  "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                  getDropLineInsetClass("point", mode),
                                )}
                              />
                            ) : null}
                          </DroppableZone>
                        <SortableBlock
                          className={cn(
                            "point-block",
                            "bg-transparent",
                            pointSelectionVisible && "selected-structured-block",
                            pointSelectionVisible && mode === "outline" && "selected-structured-block-outline",
                            mode === "outline" ? "pl-6 py-0" : mode === "draft" ? "py-0" : "px-4 py-0",
                          )}
                          data={{ kind: "point", sectionId: section.id }}
                          id={point.id}
                        >
                          {({ attributes: pointAttributes, listeners: pointListeners }) => (
                            <div className={cn((mode === "outline" || mode === "draft") ? "my-1" : undefined)}>
                              <div className={cn("point-label-row relative", mode === "outline" ? "py-0" : "py-2")}>
                                <div
                                  className="point-label-anchor relative"
                                  onMouseDownCapture={(event) => handleBlockTextMouseDownCapture(event, pointReference)}
                                >
                                  <BlockControls
                                    addLabel="Add point"
                                    containerRef={
                                      openBlockMenu?.kind === "point" && openBlockMenu.pointId === point.id
                                        ? blockMenuRef
                                        : undefined
                                    }
                                    dragging={Boolean(activeDrag)}
                                    dragHandleProps={{
                                      attributes: pointAttributes,
                                      listeners: pointListeners,
                                  }}
                                  menu={
                                    <div className="divide-y divide-line">
                                      <div className="px-3 py-3">
                                        <div className="mx-auto grid w-fit grid-cols-3 gap-3">
                                          {POINT_COLOR_ORDER.map((color) => {
                                            const colorStyle = POINT_COLOR_STYLES[color];
                                            const isActive = point.color === color;

                                            return (
                                              <button
                                                key={color}
                                                aria-label={colorStyle.label}
                                                className={cn(
                                                  "size-8 rounded-lg border-2 transition",
                                                  "hover:border-[var(--chip-outline)]",
                                                  isActive ? "border-[var(--chip-outline)]" : "border-transparent",
                                                )}
                                                onClick={() => {
                                                  pointMenuIds.forEach((pointId) => {
                                                    const location = findPointLocation(selectedDocument, pointId);

                                                    if (!location) {
                                                      return;
                                                    }

                                                    updatePointColor(selectedDocument.id, location.section.id, pointId, color);
                                                  });
                                                  setOpenBlockMenu(null);
                                                }}
                                                style={
                                                  {
                                                    "--chip-outline": colorStyle.border,
                                                    backgroundColor: colorStyle.swatch,
                                                  } as CSSProperties
                                                }
                                                type="button"
                                              />
                                            );
                                          })}
                                        </div>
                                      </div>
                                      <MenuItemButton
                                        onClick={() => {
                                          createPointVariation(selectedDocument.id, section.id, point.id);
                                          setOpenBlockMenu(null);
                                        }}
                                      >
                                        New variation
                                      </MenuItemButton>
                                      <MenuItemButton onClick={() => handleDuplicatePoints(pointMenuIds)} shortcut={duplicateShortcutLabel}>
                                        Duplicate
                                      </MenuItemButton>
                                      <MenuItemButton
                                        destructive
                                        onClick={() =>
                                          handleDeletePoints(pointMenuIds, { pointId: point.id, sectionId: section.id })
                                        }
                                        shortcut="Del"
                                      >
                                        Delete
                                      </MenuItemButton>
                                    </div>
                                  }
                                    menuOpen={
                                      openBlockMenu?.kind === "point" && openBlockMenu.pointId === point.id
                                    }
                                    onAdd={() => handleAddPoint(section.id, point.id)}
                                    onMenuToggle={(event) => {
                                      handleBlockHandleClick(event, pointReference);
                                      if (!event.shiftKey && !isToggleSelectionEvent(event)) {
                                        toggleBlockMenu({ kind: "point", pointId: point.id, sectionId: section.id });
                                      }
                                    }}
                                    selected={pointSelectionVisible}
                                    scopeClass="point-controls"
                                  />
                                  <VariationTabs
                                    activeVariationId={point.activeVariationId}
                                    onRename={(variationId, name) =>
                                      renamePointVariation(selectedDocument.id, section.id, point.id, variationId, name)
                                    }
                                    onSwitch={(variationId) =>
                                      switchPointVariation(selectedDocument.id, section.id, point.id, variationId)
                                    }
                                    variants={point.variations.map((variation) => ({
                                      id: variation.id,
                                      name: variation.name,
                                    }))}
                                  />
                                  <div
                                    className={cn(
                                      mode === "outline" ? "flex items-start gap-3 leading-[var(--beat-label-line-height)]" : undefined,
                                    )}
                                  >
                                    {mode === "outline" ? (
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none select-none flex items-center self-stretch font-serif leading-none text-muted"
                                        style={{ fontSize: "var(--beat-label-size)" }}
                                      >
                                        •
                                      </span>
                                    ) : null}
                                    <PointLabelField
                                      color={point.color}
                                      historyTarget={pointHistoryTarget(point)}
                                      mode={mode}
                                      navigationId={point.id}
                                      onKeyDown={(event) => {
                                        handleStructuredEditorEnter(event);
                                        handleStructuredEditorTab(event);
                                      }}
                                      onChange={(event) =>
                                        updatePointLabel(
                                          selectedDocument.id,
                                          section.id,
                                          point.id,
                                          event.target.value,
                                        )
                                      }
                                      placeholder={defaultPointLabel(pointIndex)}
                                      value={point.label ?? ""}
                                    />
                                  </div>
                                </div>
                              </div>

                              <div
                                {...{ [POINT_BEATS_BODY_ATTR]: point.id }}
                                className="pt-0"
                              >
                                <SortableContext
                                  items={point.beats.map((beat) => beat.id)}
                                  strategy={verticalListSortingStrategy}
                                >
                                  {point.beats.length === 0 ? (
                                    <DroppableZone
                                      className="relative"
                                      data={{ bodyAttr: POINT_BEATS_BODY_ATTR, bodyId: point.id }}
                                      id={beatEndDropId(point.id)}
                                    >
                                      <div className="relative min-h-6 py-1">
                                        {activeDrag?.kind === "beat" && activeDropId === beatEndDropId(point.id) ? (
                                          <div
                                            className={cn(
                                              "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                              getDropLineInsetClass("beat", mode),
                                            )}
                                          />
                                        ) : null}
                                      </div>
                                    </DroppableZone>
                                  ) : (
                                    <>
                                      {point.beats.map((beat, beatIndex) => {
                                        const beatReference: BlockReference = {
                                          beatId: beat.id,
                                          id: beat.id,
                                          kind: "beat",
                                          pointId: point.id,
                                          sectionId: section.id,
                                        };
                                        const beatSelected = blockSelection?.kind === "beat" && selectedBlockIds.has(beat.id);
                                        const beatSelectionVisible = beatSelected && !selectionHighlightSuppressed;
                                        const beatMenuIds = getMenuSelectionIds("beat", beat.id);
                                        const beatBreakTargets = beatMenuIds
                                          .map((beatId) => findBeatLocation(selectedDocument, beatId))
                                          .flatMap((location) => {
                                            if (!location) {
                                              return [];
                                            }

                                            const nextLocationBeat = location.point.beats[location.beatIndex + 1];

                                            if (!nextLocationBeat) {
                                              return [];
                                            }

                                            return [
                                              {
                                                nextBeatId: nextLocationBeat.id,
                                                pointId: location.point.id,
                                                sectionId: location.section.id,
                                              },
                                            ];
                                          });
                                        const breakAfterEnabled =
                                          beatBreakTargets.length > 0 &&
                                          beatBreakTargets.every((target) => {
                                            const location = findBeatLocation(selectedDocument, target.nextBeatId);
                                            return location?.beat.leadingBreak ?? false;
                                          });

                                        return (
                                    <div key={beat.id}>
                                      <DroppableZone
                                        className="relative h-2 -my-1"
                                        data={{ bodyAttr: POINT_BEATS_BODY_ATTR, bodyId: point.id }}
                                        id={beatGapId(beat.id)}
                                      >
                                        {activeDrag?.kind === "beat" && activeDropId === beatGapId(beat.id) ? (
                                          <div
                                            className={cn(
                                              "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                              getDropLineInsetClass("beat", mode),
                                            )}
                                          />
                                        ) : null}
                                      </DroppableZone>
                                    <SortableBlock
                                      className={cn(
                                        "beat-block",
                                        "bg-transparent",
                                        beatSelectionVisible && "selected-structured-block",
                                        beatSelectionVisible && mode === "outline" && "selected-structured-block-outline",
                                        mode === "outline" ? "pl-12 py-0" : mode === "draft" ? "py-0" : "px-3 py-0",
                                      )}
                                      data={{ kind: "beat", pointId: point.id, sectionId: section.id }}
                                      id={beat.id}
                                    >
                                      {({ attributes: beatAttributes, listeners: beatListeners }) => (
                                        <div
                                          className={cn(
                                            "beat-shell relative my-1",
                                            mode === "outline"
                                              ? "py-0 space-y-0"
                                              : mode === "draft"
                                              ? "py-2 space-y-0"
                                              : "py-2 space-y-3",
                                          )}
                                        >
                                          <div className="beat-label-row relative">
                                            <div
                                              className={cn(
                                                "beat-label-anchor relative",
                                                mode === "outline"
                                                  ? "flex items-start gap-3 leading-[var(--beat-label-line-height)]"
                                                  : undefined,
                                              )}
                                              onMouseDownCapture={(event) => handleBlockTextMouseDownCapture(event, beatReference)}
                                            >
                                              <BlockControls
                                                addLabel="Add beat"
                                                containerRef={
                                                  openBlockMenu?.kind === "beat" && openBlockMenu.beatId === beat.id
                                                    ? blockMenuRef
                                                    : undefined
                                                }
                                                dragging={Boolean(activeDrag)}
                                                dragHandleProps={{
                                                  attributes: beatAttributes,
                                                  listeners: beatListeners,
                                                }}
                                                menu={
                                                  <div className="divide-y divide-line">
                                                    <MenuItemButton
                                                      disabled={beatBreakTargets.length === 0}
                                                      onClick={() => {
                                                        if (beatBreakTargets.length === 0) {
                                                          return;
                                                        }

                                                        beatBreakTargets.forEach((target) => {
                                                          updateBeat(
                                                            selectedDocument.id,
                                                            target.sectionId,
                                                            target.pointId,
                                                            target.nextBeatId,
                                                            { leadingBreak: !breakAfterEnabled },
                                                          );
                                                        });
                                                      }}
                                                      selected={breakAfterEnabled}
                                                    >
                                                      Line-break after
                                                    </MenuItemButton>
                                                    <MenuItemButton
                                                      onClick={() => {
                                                        createBeatVariation(selectedDocument.id, section.id, point.id, beat.id);
                                                        setOpenBlockMenu(null);
                                                      }}
                                                    >
                                                      New variation
                                                    </MenuItemButton>
                                                    <MenuItemButton onClick={() => handleDuplicateBeats(beatMenuIds)} shortcut={duplicateShortcutLabel}>
                                                      Duplicate
                                                    </MenuItemButton>
                                                    <MenuItemButton
                                                      destructive
                                                      onClick={() =>
                                                        handleDeleteBeats(beatMenuIds, {
                                                          beatId: beat.id,
                                                          pointId: point.id,
                                                          sectionId: section.id,
                                                        })
                                                      }
                                                      shortcut="Del"
                                                    >
                                                      Delete
                                                    </MenuItemButton>
                                                  </div>
                                                }
                                                menuOpen={
                                                  openBlockMenu?.kind === "beat" && openBlockMenu.beatId === beat.id
                                                }
                                                onAdd={() => handleAddBeat(section.id, point.id, beat.id)}
                                                onMenuToggle={(event) => {
                                                  handleBlockHandleClick(event, beatReference);
                                                  if (!event.shiftKey && !isToggleSelectionEvent(event)) {
                                                    toggleBlockMenu({
                                                      beatId: beat.id,
                                                      kind: "beat",
                                                      pointId: point.id,
                                                      sectionId: section.id,
                                                    });
                                                  }
                                                }}
                                                selected={beatSelectionVisible}
                                                scopeClass="beat-controls"
                                              />
                                              <VariationTabs
                                                activeVariationId={beat.activeVariationId}
                                                onRename={(variationId, name) =>
                                                  renameBeatVariation(
                                                    selectedDocument.id,
                                                    section.id,
                                                    point.id,
                                                    beat.id,
                                                    variationId,
                                                    name,
                                                  )
                                                }
                                                onSwitch={(variationId) =>
                                                  switchBeatVariation(
                                                    selectedDocument.id,
                                                    section.id,
                                                    point.id,
                                                    beat.id,
                                                    variationId,
                                                  )
                                                }
                                                variants={beat.variations.map((variation) => ({
                                                  id: variation.id,
                                                  name: variation.name,
                                                }))}
                                              />
                                              {mode === "outline" ? (
                                                <span
                                                  aria-hidden="true"
                                                  className="pointer-events-none select-none flex items-center self-stretch font-serif leading-none text-muted"
                                                  style={{ fontSize: "var(--beat-label-size)" }}
                                                >
                                                  •
                                                </span>
                                              ) : null}
                                              <BlockLabelField
                                                className="h-auto min-h-0 p-0"
                                                historyTarget={beatHistoryTarget(beat)}
                                                mode={mode}
                                                navigationId={beat.id}
                                                navigationRole="beat"
                                                onKeyDown={(event) => {
                                                  handleEmptyBeatDelete(
                                                    event,
                                                    section.id,
                                                    point.id,
                                                    beat,
                                                  );
                                                  handleStructuredEditorEnter(event);
                                                  handleStructuredEditorTab(event);
                                                }}
                                                onChange={(event) =>
                                                  updateBeat(
                                                    selectedDocument.id,
                                                    section.id,
                                                    point.id,
                                                    beat.id,
                                                    {
                                                      label: event.target.value,
                                                      labelStatus: "fresh",
                                                    },
                                                  )
                                                }
                                                placeholder={defaultBeatLabel(beatIndex)}
                                                value={beat.label ?? ""}
                                              />
                                            </div>
                                          </div>

                                          {mode === "draft" ? (
                                            <div
                                              className="beat-body-row relative"
                                              onMouseDownCapture={(event) => handleBlockTextMouseDownCapture(event, beatReference)}
                                            >
                                              <BeatBodyField
                                                autosize
                                                historyTarget={beatBodyHistoryTarget(beat)}
                                                mode={mode}
                                                navigationId={beat.id}
                                                onKeyDown={(event) => {
                                                  handleEmptyBeatDelete(
                                                    event,
                                                    section.id,
                                                    point.id,
                                                    beat,
                                                  );
                                                  handleBeatBodyEnter(event, section.id, point.id, beat.id);
                                                  handleStructuredEditorTab(event);
                                                }}
                                                onBlur={(event) => {
                                                  finalizeBeatBody(beat.id, event.currentTarget.value);
                                                }}
                                                onChange={(event) =>
                                                  updateBeat(
                                                    selectedDocument.id,
                                                    section.id,
                                                    point.id,
                                                    beat.id,
                                                    {
                                                      content: event.target.value,
                                                    },
                                                  )
                                                }
                                                placeholder="Draft the sentence or beat here."
                                                value={beat.content}
                                              />
                                            </div>
                                          ) : null}
                                        </div>
                                      )}
                                    </SortableBlock>
                                    </div>
                                        );
                                      })}
                                      <DroppableZone
                                        className="relative h-2 -my-1"
                                        data={{ bodyAttr: POINT_BEATS_BODY_ATTR, bodyId: point.id }}
                                        id={beatEndDropId(point.id)}
                                      >
                                        {activeDrag?.kind === "beat" && activeDropId === beatEndDropId(point.id) ? (
                                          <div
                                            className={cn(
                                              "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                              getDropLineInsetClass("beat", mode),
                                            )}
                                          />
                                        ) : null}
                                      </DroppableZone>
                                    </>
                                  )}
                                </SortableContext>
                              </div>
                            </div>
                          )}
                        </SortableBlock>
                        </div>
                          )})}
                              <DroppableZone
                                className="relative h-2 -my-1"
                                data={{ bodyAttr: SECTION_POINTS_BODY_ATTR, bodyId: section.id }}
                                id={pointEndDropId(section.id)}
                              >
                                {activeDrag?.kind === "point" && activeDropId === pointEndDropId(section.id) ? (
                                  <div
                                    className={cn(
                                      "pointer-events-none absolute top-1/2 z-20 h-[2px] -translate-y-1/2 bg-[#6f8fb8]",
                                      getDropLineInsetClass("point", mode),
                                    )}
                                  />
                                ) : null}
                              </DroppableZone>
                            </>
                          )}
                        </SortableContext>
                      </div>
                    </section>
                  )}
                </SortableBlock>
            </div>
          )})}
          <DroppableZone
            data={{ bodyAttr: DOCUMENT_SECTIONS_BODY_ATTR, bodyId: "document" }}
            id={SECTION_END_DROP_ID}
          >
            <DropIndicator active={activeDrag?.kind === "section" && activeDropId === SECTION_END_DROP_ID} />
          </DroppableZone>
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {activeDrag ? (
            <DragPreview
              height={activeDrag.height}
              html={activeDrag.html}
              width={activeDrag.width}
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    );
  };

  return (
    <main className="flex h-screen flex-col overflow-hidden bg-paper text-ink">
      <div className="z-40 shrink-0 border-b border-line bg-paper/90 backdrop-blur">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2">
          <div className="justify-self-start">
            <Link
              aria-label="Home"
              className="inline-flex h-8 w-8 items-center justify-center bg-transparent text-ink transition hover:bg-paper-2"
              href="/"
              title="Home"
            >
              <House className="size-4" />
            </Link>
          </div>

          <div className="justify-self-center">
            <ModeToggle mode={mode} onChange={handleModeChange} />
          </div>

          <div className="justify-self-end">
            <div className="flex items-center gap-1">
              <Button
                aria-label="Undo"
                className="h-8 w-8 px-0"
                disabled={!canUndo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  runWorkspaceHistoryAction("undo");
                  setExportMenuOpen(false);
                  setOpenBlockMenu(null);
                }}
                title="Undo (Cmd/Ctrl+Z)"
                type="button"
              >
                <Undo2 className="size-4" />
              </Button>
              <Button
                aria-label="Redo"
                className="h-8 w-8 px-0"
                disabled={!canRedo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  runWorkspaceHistoryAction("redo");
                  setExportMenuOpen(false);
                  setOpenBlockMenu(null);
                }}
                title="Redo (Cmd/Ctrl+Shift+Z)"
                type="button"
              >
                <Redo2 className="size-4" />
              </Button>
              <div className="relative" ref={exportMenuRef}>
                <Button
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Export"
                  className="h-8 w-8 px-0"
                  onClick={() => setExportMenuOpen((open) => !open)}
                  title="Export"
                  type="button"
                >
                  <Upload className="size-4" />
                </Button>
                <div className="absolute right-0 top-full z-20 mt-2 min-w-44">
                  <AnimatedMenu open={exportMenuOpen}>
                    <div className="divide-y divide-line">
                      {[
                        { label: "Markdown", value: "markdown" as const },
                        { label: "Plain text", value: "plain" as const },
                        { label: "JSON", value: "json" as const },
                        { label: "Print / PDF", value: "print" as const },
                      ].map((option) => (
                        <MenuItemButton
                          key={option.value}
                          onClick={() => exportDocument(option.value)}
                        >
                          {option.label}
                        </MenuItemButton>
                      ))}
                    </div>
                  </AnimatedMenu>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <section className="flex flex-1 flex-col min-h-0">
          <div
            ref={editorScrollAreaRef}
            className="editorial-grid min-h-0 flex-1 overflow-y-auto px-5 py-6 scrollbar-thin"
          >
            <div className="mx-auto max-w-[720px] space-y-8 pb-64">
              <DocumentMetaPanel
                documentId={selectedDocument.id}
                onToneBlur={handleToneBlur}
                onToneDeleteBackward={handleToneDeleteBackward}
                onToneFocusHandled={() => setPendingToneFocusRowId(null)}
                onToneInsert={handleToneInsert}
                onThesisChange={(value) => updateDocumentMeta(selectedDocument.id, { thesis: value })}
                onTitleBlur={(value) => {
                  updateDocumentTitle(selectedDocument.id, value, { normalize: true });
                }}
                onTitleChange={(value) =>
                  updateDocumentTitle(selectedDocument.id, value, { normalize: false })}
                onTitleFocus={(event) => {
                  const currentValue = event.currentTarget.value.trim();

                  if (
                    currentValue === DEFAULT_DOCUMENT_TITLE ||
                    currentValue === "Untitled document"
                  ) {
                    event.currentTarget.select();
                  }
                }}
                onToneChange={updateToneRow}
                pendingToneFocusRowId={pendingToneFocusRowId}
                thesis={selectedDocument.thesis}
                title={selectedDocument.title}
                toneEditorRows={toneEditorRows}
              />

              {aiMessage ? (
                <div className="border border-line bg-paper px-4 py-3 text-sm leading-7 text-muted">
                  {aiMessage}
                </div>
              ) : null}

              {structurePreview ? (
                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center gap-3 text-[11px] text-muted">
                    <WandSparkles className="size-4" />
                    Structure proposal
                  </div>
                  <div className="mt-4 space-y-3 border border-line bg-paper-2 p-4">
                    <div className="font-ui text-2xl leading-tight">{structurePreview.summary}</div>
                    <div className="space-y-2">
                      {structurePreview.highlights.map((highlight) => (
                        <div key={highlight} className="text-sm leading-7 text-muted">
                          {highlight}
                        </div>
                      ))}
                    </div>
                    <Button onClick={applyStructureProposal} type="button" variant="ink">
                      Apply proposal
                    </Button>
                  </div>
                </div>
              ) : null}

              <div
                ref={editorCanvasRef}
                onMouseDownCapture={(event) => {
                  if (event.target === event.currentTarget && blockSelection) {
                    clearBlockSelection();
                  }
                }}
              >
                {renderEditorCanvas()}
              </div>
            </div>
          </div>
        </section>
      </div>

      {mode === "polish" ? (
        <div className="fixed bottom-5 right-5 z-50">
          <Button
            className="gap-2 shadow-[0_14px_32px_rgba(15,23,42,0.12)]"
            disabled={busyTask === "review"}
            onClick={() => setReviewPromptOpen(true)}
            type="button"
            variant="ink"
          >
            <RefreshCw className="size-4" />
            {busyTask === "review" ? "AI Comments..." : "AI Comments"}
          </Button>
        </div>
      ) : null}

      {reviewPromptOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 px-4"
          onClick={() => {
            if (busyTask === "review") {
              return;
            }

            setReviewPromptOpen(false);
          }}
        >
          <div
            className="w-full max-w-xl border border-line bg-paper shadow-[0_24px_80px_rgba(15,23,42,0.2)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-line bg-paper-2 px-6 py-5">
              <div className="text-[11px] text-muted">AI comments</div>
              <div className="mt-2 text-xl font-medium text-ink">Polish-focused review</div>
              <div className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                Add an optional review prompt to focus the pass on tone, phrasing, repetition,
                passive voice, or other local wording issues. Comments stay scoped to single beats.
              </div>
            </div>
            <div className="space-y-3 px-6 py-5">
              <div className="border border-line bg-paper-2">
                <Textarea
                  autosize
                  disabled={busyTask === "review"}
                  onChange={(event) => setReviewPromptDraft(event.target.value)}
                  placeholder="Optional: Look for passive voice, trim repetition, and keep the tone calm but specific."
                  rows={4}
                  value={reviewPromptDraft}
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-line bg-paper-2 px-6 py-4">
              <Button
                disabled={busyTask === "review"}
                onClick={() => setReviewPromptOpen(false)}
                type="button"
                variant="line"
              >
                Cancel
              </Button>
              <Button
                className="gap-2"
                disabled={busyTask === "review"}
                onClick={() => void reviewWholeDocument()}
                type="button"
                variant="ink"
              >
                <RefreshCw className="size-4" />
                {busyTask === "review" ? "Generating..." : "Generate comments"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {(mode === "outline" || mode === "draft") ? (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
          <Button
            className="gap-2 shadow-[0_14px_32px_rgba(15,23,42,0.12)]"
            disabled={busyTask === "structure"}
            onClick={refineStructure}
            type="button"
            variant="ink"
          >
            <WandSparkles className="size-4" />
            {busyTask === "structure" ? "Refining..." : "Refine structure"}
          </Button>
          <Button
            className="gap-2 shadow-[0_14px_32px_rgba(15,23,42,0.12)]"
            disabled={busyTask === "labels"}
            onClick={refreshLabels}
            type="button"
            variant="soft"
          >
            <RefreshCw className="size-4" />
            {busyTask === "labels" ? "Refreshing..." : "Refresh labels"}
          </Button>
        </div>
      ) : null}

      {isNavigating ? (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-line bg-paper px-4 py-2 text-[11px] text-muted">
          Navigating
        </div>
      ) : null}
    </main>
  );
}
