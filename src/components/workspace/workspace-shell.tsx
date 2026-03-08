"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  closestCenter,
  DndContext,
  PointerSensor,
  type DragEndEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Layers3,
  ListTree,
  PenSquare,
  Plus,
  RefreshCw,
  WandSparkles,
} from "lucide-react";

import { PolishPointEditor } from "@/components/workspace/polish-point-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  type OutlineResult,
  type RefreshLabelsResult,
  type ReviewResult,
  type RewriteResult,
  type StructureResult,
} from "@/lib/ai/schemas";
import { captureClientEvent } from "@/lib/analytics";
import {
  defaultBeatLabel,
  defaultPointLabel,
  pointToParagraph,
  resegmentPoint,
  resolveSelectionAnchor,
} from "@/lib/domain/editor";
import { documentToJson, documentToMarkdown, documentToPlainText } from "@/lib/domain/export";
import {
  type CommentThread,
  type EditorMode,
  type WritingDocument,
  createEmptyBeat,
  stampNow,
} from "@/lib/domain/schema";
import { useWorkspaceStore } from "@/lib/workspace-store";
import { downloadTextFile, createId, cn } from "@/lib/utils";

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

type PointSnapshot = {
  id: string;
  label?: string;
  sectionId: string;
  sectionTitle: string;
  text: string;
};

type SortableBlockProps = {
  children: (dragHandleProps: {
    attributes: Record<string, unknown>;
    isDragging: boolean;
    listeners: Record<string, unknown> | undefined;
  }) => React.ReactNode;
  className?: string;
  id: string;
};

function SortableBlock({ children, className, id }: SortableBlockProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(className, isDragging && "opacity-70")}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      {children({
        attributes: attributes as unknown as Record<string, unknown>,
        isDragging,
        listeners: listeners as Record<string, unknown> | undefined,
      })}
    </div>
  );
}

function ModeToggle({
  mode,
  onChange,
}: {
  mode: EditorMode;
  onChange: (mode: EditorMode) => void;
}) {
  const options: Array<{ icon: React.ReactNode; label: string; value: EditorMode }> = [
    { icon: <ListTree className="size-4" />, label: "Outline", value: "outline" },
    { icon: <PenSquare className="size-4" />, label: "Write", value: "write" },
    { icon: <Layers3 className="size-4" />, label: "Polish", value: "polish" },
  ];

  return (
    <div className="flex flex-wrap border border-line bg-paper">
      {options.map((option) => (
        <button
          key={option.value}
          className={cn(
            "inline-flex h-11 items-center gap-2 border-r border-line px-4 text-[12px] uppercase tracking-[0.18em] last:border-r-0",
            mode === option.value ? "bg-paper-3 text-ink" : "bg-paper text-muted",
          )}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function DragHandle({
  className,
  attributes,
  listeners,
}: {
  className?: string;
  attributes: Record<string, unknown>;
  listeners: Record<string, unknown> | undefined;
}) {
  return (
    <button
      className={cn(
        "inline-flex h-6 items-center justify-center bg-paper px-0 text-muted hover:text-ink",
        className,
      )}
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
  scopeClass,
  onAdd,
  dragHandleProps,
}: {
  addLabel: string;
  className?: string;
  scopeClass: string;
  onAdd: () => void;
  dragHandleProps: {
    attributes: Record<string, unknown>;
    listeners: Record<string, unknown> | undefined;
  };
}) {
  return (
    <div
      className={cn(
        "block-controls absolute top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 opacity-0 pointer-events-none transition",
        scopeClass,
        className,
      )}
      style={{ left: "calc(var(--control-gutter-width) * -1)" }}
    >
      <button
        aria-label={addLabel}
        className="inline-flex h-6 items-center justify-center bg-paper px-0 text-muted hover:text-ink"
        onClick={onAdd}
        type="button"
      >
        <Plus className="size-4" />
      </button>
      <DragHandle
        attributes={dragHandleProps.attributes}
        className="bg-paper"
        listeners={dragHandleProps.listeners}
      />
    </div>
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

function outlineToDocument(result: OutlineResult, existing: WritingDocument): WritingDocument {
  return {
    ...existing,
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
        labelStatus: "fresh",
      })),
      title: section.title,
    })),
    thesis: result.thesis,
    title: result.title,
    tone: result.tone,
    updatedAt: stampNow(),
  };
}

function findSelectionBounds(text: string, selectedText: string) {
  const start = text.indexOf(selectedText);

  if (start >= 0) {
    return {
      end: start + selectedText.length,
      start,
    };
  }

  return {
    end: Math.min(text.length, Math.max(0, selectedText.length)),
    start: 0,
  };
}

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

export function WorkspaceShell({
  activeDocumentId,
}: WorkspaceShellProps) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const [mode, setMode] = useState<EditorMode>("write");
  const [selection, setSelection] = useState<ActiveSelection | null>(null);
  const [selectionInstruction, setSelectionInstruction] = useState("");
  const [structurePreview, setStructurePreview] = useState<StructureResult | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [isNavigating, startNavigation] = useTransition();
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const hydrated = useWorkspaceStore((state) => state.hydrated);
  const documents = useWorkspaceStore((state) => state.documents);
  const comments = useWorkspaceStore((state) => state.comments);
  const suggestions = useWorkspaceStore((state) => state.suggestions);
  const settings = useWorkspaceStore((state) => state.settings);
  const updateDocumentMeta = useWorkspaceStore((state) => state.updateDocumentMeta);
  const updateSectionTitle = useWorkspaceStore((state) => state.updateSectionTitle);
  const updatePointLabel = useWorkspaceStore((state) => state.updatePointLabel);
  const updateBeat = useWorkspaceStore((state) => state.updateBeat);
  const addSection = useWorkspaceStore((state) => state.addSection);
  const addPoint = useWorkspaceStore((state) => state.addPoint);
  const addBeat = useWorkspaceStore((state) => state.addBeat);
  const reorderSections = useWorkspaceStore((state) => state.reorderSections);
  const reorderPoints = useWorkspaceStore((state) => state.reorderPoints);
  const reorderBeats = useWorkspaceStore((state) => state.reorderBeats);
  const replacePoint = useWorkspaceStore((state) => state.replacePoint);
  const replaceDocument = useWorkspaceStore((state) => state.replaceDocument);
  const saveComment = useWorkspaceStore((state) => state.saveComment);
  const saveSuggestions = useWorkspaceStore((state) => state.saveSuggestions);
  const acceptSuggestion = useWorkspaceStore((state) => state.acceptSuggestion);

  const selectedDocument =
    documents.find((document) => document.id === activeDocumentId) ??
    documents[0] ??
    null;
  const selectedFolderId = selectedDocument?.folderId ?? null;

  const documentComments = useMemo(
    () => comments.filter((comment) => comment.documentId === selectedDocument?.id),
    [comments, selectedDocument?.id],
  );
  const deferredComments = useDeferredValue(documentComments);
  const documentSuggestions = useMemo(
    () => suggestions.filter((suggestion) => suggestion.documentId === selectedDocument?.id),
    [selectedDocument?.id, suggestions],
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

  useEffect(() => {
    if (!hydrated || !selectedDocument || !selectedFolderId) {
      return;
    }

    if (selectedDocument.id !== activeDocumentId) {
      startNavigation(() => {
        router.replace(`/${selectedDocument.id}`);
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
    if (mode !== "polish" && selection) {
      setSelection(null);
      setSelectionInstruction("");
    }
  }, [mode, selection]);

  const currentPointSnapshots = useMemo(
    () => (selectedDocument ? emptyPointSnapshot(selectedDocument) : []),
    [selectedDocument],
  );

  if (!hydrated || !selectedDocument || !selectedFolderId) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8 text-sm uppercase tracking-[0.18em] text-muted">
          Loading workspace
        </div>
      </main>
    );
  }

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

  const handleSelectionChange = (nextSelection: ActiveSelection | null) => {
    if (!nextSelection) {
      return;
    }

    setSelectionInstruction("");
    setSelection(nextSelection);
  };

  const createCommentFromSelection = async () => {
    if (!selection || !selectionInstruction.trim()) {
      return;
    }

    const point = currentPointSnapshots.find((snapshot) => snapshot.id === selection.pointId);

    if (!point) {
      return;
    }

    const anchor = findSelectionBounds(point.text, selection.text);
    const comment: CommentThread = {
      anchor: {
        ...resolveSelectionAnchor(
          selectedDocument.sections
            .find((section) => section.id === selection.sectionId)!
            .points.find((candidate) => candidate.id === selection.pointId)!,
          anchor.start,
          anchor.end,
        ),
      },
      createdAt: stampNow(),
      diagnosis: "User-authored revision request.",
      documentId: selectedDocument.id,
      id: createId("comment"),
      instruction: selectionInstruction.trim(),
      optionCount: settings.optionsPerComment,
      origin: "user",
      pointId: selection.pointId,
      sectionId: selection.sectionId,
      status: "open",
      suggestionStatus: settings.autoGenerateSuggestions ? "pending" : "pending",
      updatedAt: stampNow(),
    };

    saveComment(comment);
    captureClientEvent("comment_created", { mode: "polish" });

    if (!settings.autoGenerateSuggestions) {
      setSelectionInstruction("");
      setSelection(null);
      return;
    }

    setBusyTask(comment.id);
    try {
      const result = await runAiTask<RewriteResult>("rewriteSelection", {
        documentTitle: selectedDocument.title,
        instruction: comment.instruction,
        optionCount: settings.optionsPerComment,
        point,
        selectedText: comment.anchor.selectedText,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });

      saveSuggestions(
        comment.id,
        result.options.map((option, index) => ({
          commentId: comment.id,
          content: option.content,
          createdAt: stampNow(),
          documentId: selectedDocument.id,
          id: createId("suggestion"),
          index,
          label: option.label,
          pointId: comment.pointId,
          rationale: option.rationale,
          sectionId: comment.sectionId,
          status: "ready",
        })),
      );
      captureClientEvent("rewrite_suggestion_generated", { source: "selection" });
      setSelectionInstruction("");
      setSelection(null);
      setAiMessage("Rewrite options generated.");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Rewrite generation failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const generateSuggestionsForComment = async (comment: CommentThread) => {
    const point = currentPointSnapshots.find((snapshot) => snapshot.id === comment.pointId);

    if (!point) {
      return;
    }

    setBusyTask(comment.id);
    try {
      const result = await runAiTask<RewriteResult>("rewriteSelection", {
        documentTitle: selectedDocument.title,
        instruction: comment.instruction,
        optionCount: comment.optionCount,
        point,
        selectedText: comment.anchor.selectedText,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });

      saveSuggestions(
        comment.id,
        result.options.map((option, index) => ({
          commentId: comment.id,
          content: option.content,
          createdAt: stampNow(),
          documentId: selectedDocument.id,
          id: createId("suggestion"),
          index,
          label: option.label,
          pointId: comment.pointId,
          rationale: option.rationale,
          sectionId: comment.sectionId,
          status: "ready",
        })),
      );
      captureClientEvent("rewrite_suggestion_generated", { source: "batch" });
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Suggestion generation failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const reviewWholeDocument = async () => {
    setBusyTask("review");
    try {
      const result = await runAiTask<ReviewResult>("reviewDocument", {
        documentTitle: selectedDocument.title,
        optionCount: settings.optionsPerComment,
        points: currentPointSnapshots,
        thesis: selectedDocument.thesis,
        tone: selectedDocument.tone,
      });

      result.comments.forEach((entry) => {
        const point = currentPointSnapshots.find((snapshot) => snapshot.id === entry.pointId);

        if (!point) {
          return;
        }

        const bounds = findSelectionBounds(point.text, entry.selectedText);
        const commentId = createId("comment");

        saveComment({
          anchor: resolveSelectionAnchor(
            selectedDocument.sections
              .find((section) => section.id === entry.sectionId)!
              .points.find((candidate) => candidate.id === entry.pointId)!,
            bounds.start,
            bounds.end,
          ),
          createdAt: stampNow(),
          diagnosis: entry.diagnosis,
          documentId: selectedDocument.id,
          id: commentId,
          instruction: entry.instruction,
          optionCount: settings.optionsPerComment,
          origin: "ai",
          pointId: entry.pointId,
          sectionId: entry.sectionId,
          status: "open",
          suggestionStatus: "ready",
          updatedAt: stampNow(),
        });

        saveSuggestions(
          commentId,
          entry.suggestions.map((option, index) => ({
            commentId,
            content: option.content,
            createdAt: stampNow(),
            documentId: selectedDocument.id,
            id: createId("suggestion"),
            index,
            label: option.label,
            pointId: entry.pointId,
            rationale: option.rationale,
            sectionId: entry.sectionId,
            status: "ready",
          })),
        );
      });

      setAiMessage("AI comments added across the document.");
      captureClientEvent("document_review_generated");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Document review failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const refineStructure = async () => {
    setBusyTask("structure");
    try {
      const result = await runAiTask<StructureResult>("structureDocument", {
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
    setBusyTask("labels");
    try {
      const result = await runAiTask<RefreshLabelsResult>("refreshLabels", {
        points: currentPointSnapshots,
      });

      result.points.forEach((entry) => {
        const section = selectedDocument.sections.find((candidate) =>
          candidate.points.some((point) => point.id === entry.pointId),
        );
        const point = section?.points.find((candidate) => candidate.id === entry.pointId);

        if (!section || !point) {
          return;
        }

        updatePointLabel(selectedDocument.id, section.id, point.id, entry.label);
        point.beats.forEach((beat, index) => {
          updateBeat(selectedDocument.id, section.id, point.id, beat.id, {
            label: entry.beats[index]?.label ?? beat.label,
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

  const handleSectionDragEnd = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) {
      return;
    }

    const activeIndex = selectedDocument.sections.findIndex((section) => section.id === event.active.id);
    const overIndex = selectedDocument.sections.findIndex((section) => section.id === event.over?.id);

    if (activeIndex >= 0 && overIndex >= 0) {
      reorderSections(selectedDocument.id, activeIndex, overIndex);
    }
  };

  const renderEditorCanvas = () => {
    if (mode === "polish") {
      return (
        <div className="space-y-8">
          {selectedDocument.sections.map((section) => (
            <section key={section.id} className="space-y-5">
              <div>
                <h2 className="font-serif text-6xl font-medium leading-none tracking-[-0.05em]">
                  {section.title}
                </h2>
              </div>
              <div className="space-y-4">
                {section.points.map((point) => {
                  const paragraph = pointToParagraph(point);
                  const pointComments = commentsByPointId[point.id] ?? [];

                  return (
                    <div key={point.id}>
                      <div className="relative">
                        <PolishPointEditor
                          onChange={(nextText) => {
                            replacePoint(selectedDocument.id, section.id, point.id, (currentPoint) =>
                              resegmentPoint(currentPoint, nextText),
                            );
                          }}
                          onSelectionChange={handleSelectionChange}
                          pointId={point.id}
                          sectionId={section.id}
                          text={paragraph.text}
                        />
                        {selection?.pointId === point.id ? (
                          <div
                            className="absolute z-10 w-[min(320px,calc(100%-2rem))] border border-line bg-paper p-3 shadow-[0_14px_32px_rgba(15,23,42,0.08)]"
                            style={{
                              left: `${selection.overlayLeft}px`,
                              top: `${selection.overlayTop}px`,
                            }}
                          >
                            <div className="space-y-3">
                              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                                Selected text
                              </div>
                              <div className="text-sm leading-6 text-muted">{selection.text}</div>
                              <Textarea
                                className="min-h-24"
                                onChange={(event) => setSelectionInstruction(event.target.value)}
                                placeholder="Make this sharper. Less abstract. Tie it back to the thesis."
                                value={selectionInstruction}
                              />
                              <Button
                                className="w-full"
                                disabled={!selectionInstruction.trim() || busyTask !== null}
                                onClick={createCommentFromSelection}
                                type="button"
                                variant="ink"
                              >
                                {busyTask ? "Generating..." : "Create comment"}
                              </Button>
                              <Button
                                className="w-full"
                                onClick={() => {
                                  setSelection(null);
                                  setSelectionInstruction("");
                                }}
                                type="button"
                                variant="ghost"
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                      {pointComments.length ? (
                        <div className="space-y-3 pt-2">
                          {pointComments.map((comment) => {
                            const commentSuggestions = (suggestionsByCommentId[comment.id] ?? []).sort(
                              (left, right) => left.index - right.index,
                            );

                            return (
                              <article key={comment.id} className="border border-line bg-paper-2 p-4">
                                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                                  {comment.origin === "ai" ? "AI review" : "User comment"}
                                </div>
                                <div className="mt-2 border border-dashed border-line bg-paper px-3 py-3 text-sm leading-7">
                                  {comment.anchor.selectedText}
                                </div>
                                <div className="mt-3 text-sm leading-7 text-muted">{comment.instruction}</div>
                                {comment.diagnosis ? (
                                  <div className="mt-2 text-sm leading-7 text-muted">{comment.diagnosis}</div>
                                ) : null}

                                <div className="mt-4 space-y-3">
                                  {commentSuggestions.length ? (
                                    commentSuggestions.map((suggestion) => (
                                      <div key={suggestion.id} className="border border-line bg-paper p-3">
                                        <div className="text-[11px] uppercase tracking-[0.16em] text-muted">
                                          {suggestion.label}
                                        </div>
                                        <div className="mt-3 font-serif text-[18px] leading-8">
                                          {suggestion.content}
                                        </div>
                                        <div className="mt-3 text-sm leading-7 text-muted">
                                          {suggestion.rationale}
                                        </div>
                                        <div className="mt-4">
                                          <Button
                                            onClick={() => acceptSuggestion(suggestion.id)}
                                            type="button"
                                            variant="ink"
                                          >
                                            Accept
                                          </Button>
                                        </div>
                                      </div>
                                    ))
                                  ) : (
                                    <Button
                                      disabled={busyTask === comment.id}
                                      onClick={() => generateSuggestionsForComment(comment)}
                                      type="button"
                                      variant="soft"
                                    >
                                      Generate suggestions
                                    </Button>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      );
    }

    return (
      <DndContext
        collisionDetection={closestCenter}
        onDragEnd={handleSectionDragEnd}
        sensors={sensors}
      >
        <SortableContext
          items={selectedDocument.sections.map((section) => section.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-0">
            {selectedDocument.sections.map((section) => (
              <SortableBlock key={section.id} className="section-block bg-paper" id={section.id}>
                {({ attributes, listeners }) => (
                  <section className="space-y-0 px-4 pt-0">
                    <div className="section-label-row relative">
                      <BlockControls
                        addLabel="Add section"
                        dragHandleProps={{ attributes, listeners }}
                        onAdd={() => addSection(selectedDocument.id)}
                        scopeClass="section-controls"
                      />
                      <div className="min-w-0 flex-1">
                        <input
                          className="w-full bg-transparent px-0 py-0 text-ink outline-none placeholder:text-muted"
                          onChange={(event) =>
                            updateSectionTitle(selectedDocument.id, section.id, event.target.value)
                          }
                          placeholder="Untitled section"
                          style={{
                            fontFamily: "var(--font-serif)",
                            fontSize: "clamp(3rem, 5vw, 3.75rem)",
                            fontWeight: 500,
                            letterSpacing: "-0.05em",
                            lineHeight: 1,
                          }}
                          value={section.title}
                        />
                      </div>
                    </div>

                    <DndContext
                      collisionDetection={closestCenter}
                      onDragEnd={(event) => {
                        if (!event.over || event.active.id === event.over.id) {
                          return;
                        }

                        const activeIndex = section.points.findIndex((point) => point.id === event.active.id);
                        const overIndex = section.points.findIndex((point) => point.id === event.over?.id);

                        if (activeIndex >= 0 && overIndex >= 0) {
                          reorderPoints(selectedDocument.id, section.id, activeIndex, overIndex);
                        }
                      }}
                      sensors={sensors}
                    >
                      <SortableContext
                        items={section.points.map((point) => point.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-0">
                          {section.points.map((point, pointIndex) => (
                            <SortableBlock
                              key={point.id}
                              className={cn(
                                "point-block bg-paper",
                                mode === "write" ? "py-0" : "px-4 py-0",
                              )}
                              id={point.id}
                            >
                              {({ attributes: pointAttributes, listeners: pointListeners }) => (
                                <div className="space-y-0">
                    <div className="point-label-row relative">
                      <BlockControls
                        addLabel="Add point"
                        dragHandleProps={{
                                        attributes: pointAttributes,
                                        listeners: pointListeners,
                                      }}
                                      onAdd={() => addPoint(selectedDocument.id, section.id)}
                                      scopeClass="point-controls"
                                    />
                                    <div className="min-w-0">
                                      <div className="relative inline-block max-w-full bg-[#f2e39b]/55 align-top">
                                        <span
                                          aria-hidden="true"
                                          className="invisible inline-flex h-10 items-center whitespace-pre px-2 leading-[1.2]"
                                        >
                                          {point.label || " "}
                                        </span>
                                        <Input
                                          className="absolute inset-0 h-10 min-w-0 bg-transparent px-2 leading-[1.2]"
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

                                  <DndContext
                                    collisionDetection={closestCenter}
                                    onDragEnd={(event) => {
                                      if (!event.over || event.active.id === event.over.id) {
                                        return;
                                      }

                                      const activeIndex = point.beats.findIndex(
                                        (beat) => beat.id === event.active.id,
                                      );
                                      const overIndex = point.beats.findIndex(
                                        (beat) => beat.id === event.over?.id,
                                      );

                                      if (activeIndex >= 0 && overIndex >= 0) {
                                        reorderBeats(
                                          selectedDocument.id,
                                          section.id,
                                          point.id,
                                          activeIndex,
                                          overIndex,
                                        );
                                      }
                                    }}
                                    sensors={sensors}
                                  >
                                    <SortableContext
                                      items={point.beats.map((beat) => beat.id)}
                                      strategy={verticalListSortingStrategy}
                                    >
                                      <div className="space-y-0">
                                        {point.beats.map((beat, beatIndex) => (
                                          <SortableBlock
                                            key={beat.id}
                                            className={cn(
                                              "beat-block bg-paper",
                                              mode === "write" ? "py-0" : "px-3 py-0",
                                            )}
                                            id={beat.id}
                                          >
                                            {({ attributes: beatAttributes, listeners: beatListeners }) => (
                                              <div
                                                className={cn(
                                                  "py-3",
                                                  mode === "write" ? "space-y-0" : "space-y-3",
                                                )}
                                              >
                                                <div className="beat-label-row relative">
                                                  <BlockControls
                                                    addLabel="Add beat"
                                                    dragHandleProps={{
                                                      attributes: beatAttributes,
                                                      listeners: beatListeners,
                                                    }}
                                                    onAdd={() =>
                                                      addBeat(selectedDocument.id, section.id, point.id)
                                                    }
                                                    scopeClass="beat-controls"
                                                  />
                                                  <div className="min-w-0">
                                                    <Input
                                                      className={cn(
                                                        "font-semibold placeholder:font-semibold",
                                                        mode === "write" ? "px-0" : undefined,
                                                      )}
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
                                                      style={{
                                                        fontWeight: 600,
                                                        fontSize: "var(--beat-label-size)",
                                                        lineHeight: "var(--beat-label-line-height)",
                                                      }}
                                                      value={beat.label ?? ""}
                                                    />
                                                  </div>
                                                </div>

                                                {mode === "write" ? (
                                                  <div className="beat-body-row relative">
                                                    <Textarea
                                                      autosize
                                                      className="bg-paper px-0 py-0"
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
                                                      style={{
                                                        fontSize: "var(--editorial-copy-size)",
                                                        lineHeight: "var(--editorial-copy-line-height)",
                                                      }}
                                                      value={beat.content}
                                                    />
                                                  </div>
                                                ) : null}
                                              </div>
                                            )}
                                          </SortableBlock>
                                        ))}
                                      </div>
                                    </SortableContext>
                                  </DndContext>
                                </div>
                              )}
                            </SortableBlock>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>

                  </section>
                )}
              </SortableBlock>
            ))}
          </div>
        </SortableContext>
      </DndContext>
    );
  };

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="min-h-screen">
        <section>
          <div className="border-b border-line bg-paper/90 px-5 py-4 backdrop-blur">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <div className="justify-self-start">
                <Link href="/" className="text-[11px] uppercase tracking-[0.18em] text-muted hover:text-ink">
                  Home
                </Link>
              </div>

              <div className="justify-self-center">
                <ModeToggle mode={mode} onChange={setMode} />
              </div>

              <div className="justify-self-end">
                <div className="relative" ref={exportMenuRef}>
                  <Button
                    aria-expanded={exportMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setExportMenuOpen((open) => !open)}
                    type="button"
                  >
                    Export
                  </Button>
                  {exportMenuOpen ? (
                    <div className="absolute right-0 top-full z-20 mt-2 min-w-44 border border-line bg-paper shadow-[0_12px_40px_rgba(15,23,42,0.08)]">
                      {[
                        { label: "Markdown", value: "markdown" as const },
                        { label: "Plain text", value: "plain" as const },
                        { label: "JSON", value: "json" as const },
                        { label: "Print / PDF", value: "print" as const },
                      ].map((option) => (
                        <button
                          key={option.value}
                          className="flex w-full items-center justify-between border-b border-line px-3 py-3 text-left text-[11px] uppercase tracking-[0.18em] text-ink last:border-b-0 hover:bg-paper-2"
                          onClick={() => exportDocument(option.value)}
                          type="button"
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div className="editorial-grid h-[calc(100vh-140px)] overflow-y-auto px-5 py-6 scrollbar-thin">
            <div className="mx-auto max-w-[720px] space-y-6">
              <div className="border border-line bg-paper p-5">
                <div className="space-y-3">
                  <Input
                    className="h-auto border-0 px-0 py-0 font-serif text-4xl leading-tight tracking-[-0.04em]"
                    onChange={(event) =>
                      updateDocumentMeta(selectedDocument.id, { title: event.target.value })
                    }
                    value={selectedDocument.title}
                  />
                  <Textarea
                    className="min-h-28"
                    onChange={(event) =>
                      updateDocumentMeta(selectedDocument.id, { thesis: event.target.value })
                    }
                    placeholder="State the document's thesis in one or two sentences."
                    value={selectedDocument.thesis}
                  />
                  <Input
                    onChange={(event) =>
                      updateDocumentMeta(selectedDocument.id, {
                        tone: event.target.value
                          .split(",")
                          .map((item) => item.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Precise, reflective, calm"
                    value={selectedDocument.tone.join(", ")}
                  />
                </div>
              </div>

              {aiMessage ? (
                <div className="border border-line bg-paper px-4 py-3 text-sm leading-7 text-muted">
                  {aiMessage}
                </div>
              ) : null}

              {structurePreview ? (
                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                    <WandSparkles className="size-4" />
                    Structure proposal
                  </div>
                  <div className="mt-4 space-y-3 border border-line bg-paper-2 p-4">
                    <div className="font-serif text-2xl leading-tight">{structurePreview.summary}</div>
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

              {renderEditorCanvas()}
            </div>
          </div>
        </section>
      </div>

      {mode === "polish" ? (
        <div className="fixed bottom-5 right-5 z-50">
          <Button
            className="gap-2 shadow-[0_14px_32px_rgba(15,23,42,0.12)]"
            disabled={busyTask === "review"}
            onClick={reviewWholeDocument}
            type="button"
            variant="ink"
          >
            <RefreshCw className="size-4" />
            {busyTask === "review" ? "AI Comments..." : "AI Comments"}
          </Button>
        </div>
      ) : null}

      {(mode === "outline" || mode === "write") ? (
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
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-line bg-paper px-4 py-2 text-[11px] uppercase tracking-[0.18em] text-muted">
          Navigating
        </div>
      ) : null}
    </main>
  );
}
