"use client";

import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { UserButton, useAuth } from "@clerk/nextjs";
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
  FileText,
  FolderOpen,
  GripVertical,
  Layers3,
  ListTree,
  PenSquare,
  RefreshCw,
  Sparkles,
  WandSparkles,
} from "lucide-react";

import { PolishPointEditor } from "@/components/workspace/polish-point-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pill } from "@/components/ui/pill";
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
  sectionWordCount,
} from "@/lib/domain/editor";
import { documentToJson, documentToMarkdown, documentToPlainText } from "@/lib/domain/export";
import {
  type CommentThread,
  type EditorMode,
  type WritingDocument,
  createDocument as createDocumentRecord,
  createEmptyBeat,
  stampNow,
} from "@/lib/domain/schema";
import { useMockWorkspaceStore } from "@/lib/mock/workspace-store";
import { type AppServiceStatus } from "@/lib/service-status";
import { downloadTextFile, formatTimestamp, createId, cn } from "@/lib/utils";

type WorkspaceShellProps = {
  activeDocumentId?: string;
  activeFolderId?: string;
  serviceStatus: AppServiceStatus;
};

type InspectorTab = "ai" | "metadata" | "revision";

type ActiveSelection = {
  end: number;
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
  attributes,
  listeners,
}: {
  attributes: Record<string, unknown>;
  listeners: Record<string, unknown> | undefined;
}) {
  return (
    <button
      className="inline-flex h-8 w-8 items-center justify-center border border-line bg-paper-2 text-muted hover:text-ink"
      type="button"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-4" />
    </button>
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

function WorkspaceAuthControls({ clerkEnabled }: { clerkEnabled: boolean }) {
  const { isSignedIn } = useAuth();

  if (!clerkEnabled) {
    return null;
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {isSignedIn ? (
        <div className="flex items-center gap-3 border border-line bg-paper px-3 py-2">
          <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Account</div>
          <UserButton />
        </div>
      ) : (
        <>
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
        </>
      )}
    </div>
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
  activeFolderId,
  serviceStatus,
}: WorkspaceShellProps) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const [mode, setMode] = useState<EditorMode>("write");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("metadata");
  const [selection, setSelection] = useState<ActiveSelection | null>(null);
  const [selectionInstruction, setSelectionInstruction] = useState("");
  const [importInput, setImportInput] = useState("");
  const [outlinePreview, setOutlinePreview] = useState<OutlineResult | null>(null);
  const [structurePreview, setStructurePreview] = useState<StructureResult | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [isNavigating, startNavigation] = useTransition();

  const hydrated = useMockWorkspaceStore((state) => state.hydrated);
  const folders = useMockWorkspaceStore((state) => state.folders);
  const documents = useMockWorkspaceStore((state) => state.documents);
  const comments = useMockWorkspaceStore((state) => state.comments);
  const suggestions = useMockWorkspaceStore((state) => state.suggestions);
  const settings = useMockWorkspaceStore((state) => state.settings);
  const createFolder = useMockWorkspaceStore((state) => state.createFolder);
  const createDocumentAction = useMockWorkspaceStore((state) => state.createDocument);
  const deleteDocument = useMockWorkspaceStore((state) => state.deleteDocument);
  const updateDocumentMeta = useMockWorkspaceStore((state) => state.updateDocumentMeta);
  const updateSectionTitle = useMockWorkspaceStore((state) => state.updateSectionTitle);
  const updatePointLabel = useMockWorkspaceStore((state) => state.updatePointLabel);
  const updateBeat = useMockWorkspaceStore((state) => state.updateBeat);
  const addSection = useMockWorkspaceStore((state) => state.addSection);
  const addPoint = useMockWorkspaceStore((state) => state.addPoint);
  const addBeat = useMockWorkspaceStore((state) => state.addBeat);
  const reorderSections = useMockWorkspaceStore((state) => state.reorderSections);
  const reorderPoints = useMockWorkspaceStore((state) => state.reorderPoints);
  const reorderBeats = useMockWorkspaceStore((state) => state.reorderBeats);
  const replacePoint = useMockWorkspaceStore((state) => state.replacePoint);
  const replaceDocument = useMockWorkspaceStore((state) => state.replaceDocument);
  const saveComment = useMockWorkspaceStore((state) => state.saveComment);
  const saveSuggestions = useMockWorkspaceStore((state) => state.saveSuggestions);
  const acceptSuggestion = useMockWorkspaceStore((state) => state.acceptSuggestion);
  const updateRevisionSettings = useMockWorkspaceStore((state) => state.updateRevisionSettings);

  const selectedFolder =
    folders.find((folder) => folder.id === activeFolderId) ??
    folders[0] ??
    null;
  const documentsInFolder = selectedFolder
    ? documents.filter((document) => document.folderId === selectedFolder.id)
    : documents;
  const selectedDocument =
    documents.find((document) => document.id === activeDocumentId) ??
    documentsInFolder[0] ??
    documents[0] ??
    null;

  const documentComments = useMemo(
    () => comments.filter((comment) => comment.documentId === selectedDocument?.id),
    [comments, selectedDocument?.id],
  );
  const deferredComments = useDeferredValue(documentComments);
  const documentSuggestions = useMemo(
    () => suggestions.filter((suggestion) => suggestion.documentId === selectedDocument?.id),
    [selectedDocument?.id, suggestions],
  );

  useEffect(() => {
    if (!hydrated || !selectedDocument || !selectedFolder) {
      return;
    }

    if (selectedDocument.id !== activeDocumentId || selectedFolder.id !== activeFolderId) {
      startNavigation(() => {
        router.replace(`/app/folders/${selectedFolder.id}/documents/${selectedDocument.id}`);
      });
    }
  }, [
    activeDocumentId,
    activeFolderId,
    hydrated,
    router,
    selectedDocument,
    selectedFolder,
    startNavigation,
  ]);

  const currentPointSnapshots = useMemo(
    () => (selectedDocument ? emptyPointSnapshot(selectedDocument) : []),
    [selectedDocument],
  );

  if (!hydrated || !selectedDocument || !selectedFolder) {
    return (
      <main className="min-h-screen bg-paper p-6">
        <div className="border border-line bg-paper-2 p-8">
          <Pill tone="sage">Loading workspace</Pill>
        </div>
      </main>
    );
  }

  const createDocument = () => {
    const newDocumentId = createDocumentAction(selectedFolder.id, {
      title: `Untitled draft ${documentsInFolder.length + 1}`,
    });
    captureClientEvent("document_created", { source: "workspace" });
    router.push(`/app/folders/${selectedFolder.id}/documents/${newDocumentId}`);
  };

  const createNewFolder = () => {
    const folderId = createFolder(`New folder ${folders.length + 1}`);
    captureClientEvent("folder_created");
    router.push(`/app/folders/${folderId}`);
  };

  const exportDocument = (format: "json" | "markdown" | "plain" | "print") => {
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
    setInspectorTab("revision");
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

      setInspectorTab("revision");
      setAiMessage("Editorial review comments added across the document.");
      captureClientEvent("document_review_generated");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Document review failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const generateOutline = async () => {
    if (!importInput.trim()) {
      return;
    }

    setBusyTask("outline");
    try {
      const result = await runAiTask<OutlineResult>("outline", {
        freeform: importInput,
        preferredTone: selectedDocument.tone,
      });

      setOutlinePreview(result);
      setAiMessage("Structured outline generated.");
      captureClientEvent("outline_import_generated");
    } catch (error) {
      setAiMessage(error instanceof Error ? error.message : "Outline generation failed.");
    } finally {
      setBusyTask(null);
    }
  };

  const applyOutlinePreview = (target: "current" | "new") => {
    if (!outlinePreview) {
      return;
    }

    if (target === "current") {
      replaceDocument(selectedDocument.id, outlineToDocument(outlinePreview, selectedDocument));
    } else {
      const newDocument = outlineToDocument(
        outlinePreview,
        createDocumentRecord(selectedFolder.id, { title: outlinePreview.title }),
      );
      const newId = createDocumentAction(selectedFolder.id, newDocument);
      router.push(`/app/folders/${selectedFolder.id}/documents/${newId}`);
    }

    setOutlinePreview(null);
    setImportInput("");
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
              <div className="border-b border-line pb-3">
                <h2 className="font-serif text-4xl leading-tight">{section.title}</h2>
              </div>
              <div className="space-y-4">
                {section.points.map((point) => {
                  const paragraph = pointToParagraph(point);

                  return (
                    <div key={point.id} className="space-y-2">
                      <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                        {point.label || defaultPointLabel(section.points.indexOf(point))}
                      </div>
                      <PolishPointEditor
                        className={selection?.pointId === point.id ? "border-ink" : undefined}
                        onChange={(nextText) => {
                          replacePoint(selectedDocument.id, section.id, point.id, (currentPoint) =>
                            resegmentPoint(currentPoint, nextText),
                          );
                        }}
                        onSelectionChange={(nextSelection) => {
                          setSelection(nextSelection);
                          if (nextSelection) {
                            setInspectorTab("revision");
                          }
                        }}
                        pointId={point.id}
                        sectionId={section.id}
                        text={paragraph.text}
                      />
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
          <div className="space-y-5">
            {selectedDocument.sections.map((section, sectionIndex) => (
              <SortableBlock key={section.id} className="border border-line bg-paper" id={section.id}>
                {({ attributes, listeners }) => (
                  <section className="space-y-4 p-4">
                    <div className="flex items-start gap-3 border-b border-line pb-4">
                      <DragHandle attributes={attributes} listeners={listeners} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                          Section {sectionIndex + 1}
                        </div>
                        <Input
                          className="mt-2 h-auto border-0 px-0 py-0 font-serif text-4xl tracking-[-0.04em]"
                          onChange={(event) =>
                            updateSectionTitle(selectedDocument.id, section.id, event.target.value)
                          }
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
                        <div className="space-y-4">
                          {section.points.map((point, pointIndex) => (
                            <SortableBlock
                              key={point.id}
                              className="border border-line bg-paper-2 p-4"
                              id={point.id}
                            >
                              {({ attributes: pointAttributes, listeners: pointListeners }) => (
                                <div className="space-y-4">
                                  <div className="flex items-start gap-3">
                                    <DragHandle attributes={pointAttributes} listeners={pointListeners} />
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                                        Point {pointIndex + 1}
                                      </div>
                                      <Input
                                        className="mt-2"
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
                                      <div className="space-y-3">
                                        {point.beats.map((beat, beatIndex) => (
                                          <SortableBlock
                                            key={beat.id}
                                            className="border border-line bg-paper p-3"
                                            id={beat.id}
                                          >
                                            {({ attributes: beatAttributes, listeners: beatListeners }) => (
                                              <div className="space-y-3">
                                                <div className="flex items-start gap-3">
                                                  <DragHandle
                                                    attributes={beatAttributes}
                                                    listeners={beatListeners}
                                                  />
                                                  <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-[1fr_auto]">
                                                    <Input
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
                                                    <button
                                                      className={cn(
                                                        "h-10 border px-3 text-[11px] uppercase tracking-[0.16em]",
                                                        beat.leadingBreak
                                                          ? "border-ink bg-paper-3 text-ink"
                                                          : "border-line bg-paper text-muted",
                                                      )}
                                                      onClick={() =>
                                                        updateBeat(
                                                          selectedDocument.id,
                                                          section.id,
                                                          point.id,
                                                          beat.id,
                                                          { leadingBreak: !beat.leadingBreak },
                                                        )
                                                      }
                                                      type="button"
                                                    >
                                                      Break before
                                                    </button>
                                                  </div>
                                                </div>

                                                {mode === "write" ? (
                                                  <Textarea
                                                    className="min-h-24 bg-paper"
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
                                                ) : (
                                                  <div className="border border-dashed border-line bg-paper-2 px-3 py-2 text-sm text-muted">
                                                    {beat.label || defaultBeatLabel(beatIndex)}
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </SortableBlock>
                                        ))}
                                      </div>
                                    </SortableContext>
                                  </DndContext>

                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      onClick={() => addBeat(selectedDocument.id, section.id, point.id)}
                                      type="button"
                                      variant="soft"
                                    >
                                      Add beat
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </SortableBlock>
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>

                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => addPoint(selectedDocument.id, section.id)} type="button" variant="soft">
                        Add point
                      </Button>
                    </div>
                  </section>
                )}
              </SortableBlock>
            ))}
          </div>
        </SortableContext>
      </DndContext>
    );
  };

  const totalWords = selectedDocument.sections.reduce(
    (total, section) => total + sectionWordCount(section),
    0,
  );

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_360px]">
        <aside className="border-b border-line bg-paper-2 lg:border-b-0 lg:border-r">
          <div className="space-y-6 p-5">
            <div className="border border-line bg-paper p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Workspace</div>
                  <div className="mt-2 font-serif text-3xl">Writing App</div>
                </div>
                <Link href="/">
                  <Button variant="ghost">Home</Button>
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Pill tone={serviceStatus.clerk ? "sage" : serviceStatus.clerkMisconfigured ? "rose" : "muted"}>
                  {serviceStatus.clerk
                    ? "Auth live"
                    : serviceStatus.clerkMisconfigured
                      ? "Auth misconfigured"
                      : "Auth off"}
                </Pill>
                <Pill tone={serviceStatus.convex ? "sage" : "muted"}>
                  {serviceStatus.convex ? "Convex live" : "Demo data"}
                </Pill>
                <Pill tone={serviceStatus.ai ? "rose" : "muted"}>
                  {serviceStatus.ai ? "OpenRouter live" : "Local AI"}
                </Pill>
              </div>

              <WorkspaceAuthControls clerkEnabled={serviceStatus.clerk} />
            </div>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Folders</div>
                <Button onClick={createNewFolder} type="button">
                  New folder
                </Button>
              </div>
              <div className="space-y-2">
                {folders.map((folder) => (
                  <button
                    key={folder.id}
                    className={cn(
                      "block w-full border px-3 py-3 text-left",
                      folder.id === selectedFolder.id
                        ? "border-ink bg-paper text-ink"
                        : "border-line bg-paper-2 text-muted",
                    )}
                    onClick={() => router.push(`/app/folders/${folder.id}`)}
                    type="button"
                  >
                    <div className="flex items-center gap-3">
                      <FolderOpen className="size-4" />
                      <div className="font-medium">{folder.name}</div>
                    </div>
                    {folder.description ? (
                      <div className="mt-2 text-sm leading-6">{folder.description}</div>
                    ) : null}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Documents</div>
                <Button onClick={createDocument} type="button" variant="ink">
                  New draft
                </Button>
              </div>
              <div className="space-y-2">
                {documentsInFolder.map((document) => (
                  <button
                    key={document.id}
                    className={cn(
                      "block w-full border px-3 py-3 text-left",
                      document.id === selectedDocument.id
                        ? "border-ink bg-paper text-ink"
                        : "border-line bg-paper-2 text-muted",
                    )}
                    onClick={() =>
                      router.push(`/app/folders/${document.folderId}/documents/${document.id}`)
                    }
                    type="button"
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="size-4" />
                      <div className="font-medium">{document.title}</div>
                    </div>
                    <div className="mt-2 text-xs uppercase tracking-[0.16em]">
                      Updated {formatTimestamp(document.updatedAt)}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        </aside>

        <section className="border-b border-line lg:border-b-0">
          <div className="flex items-center justify-between gap-4 border-b border-line bg-paper/90 px-5 py-4 backdrop-blur">
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                {selectedFolder.name} / {selectedDocument.title}
              </div>
              <ModeToggle mode={mode} onChange={setMode} />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => addSection(selectedDocument.id)} type="button" variant="soft">
                Add section
              </Button>
              <Button onClick={() => exportDocument("markdown")} type="button">
                Export MD
              </Button>
              <Button onClick={() => exportDocument("plain")} type="button">
                Export TXT
              </Button>
              <Button onClick={() => exportDocument("json")} type="button">
                Export JSON
              </Button>
              <Button onClick={() => exportDocument("print")} type="button">
                Print / PDF
              </Button>
            </div>
          </div>

          <div className="editorial-grid h-[calc(100vh-97px)] overflow-y-auto px-5 py-6 scrollbar-thin">
            {renderEditorCanvas()}
          </div>
        </section>

        <aside className="bg-paper-2 lg:border-l lg:border-line">
          <div className="flex border-b border-line bg-paper px-3 py-3">
            {(["metadata", "revision", "ai"] as InspectorTab[]).map((tab) => (
              <button
                key={tab}
                className={cn(
                  "flex-1 border-r border-line px-3 py-2 text-[11px] uppercase tracking-[0.18em] last:border-r-0",
                  inspectorTab === tab ? "bg-paper-3 text-ink" : "text-muted",
                )}
                onClick={() => setInspectorTab(tab)}
                type="button"
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="h-[calc(100vh-61px)] space-y-6 overflow-y-auto p-5 scrollbar-thin">
            {aiMessage ? (
              <div className="border border-line bg-paper px-3 py-3 text-sm leading-7 text-muted">
                {aiMessage}
              </div>
            ) : null}

            {inspectorTab === "metadata" ? (
              <div className="space-y-4">
                <div className="border border-line bg-paper p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Document metadata</div>
                  <div className="mt-4 space-y-3">
                    <Input
                      onChange={(event) =>
                        updateDocumentMeta(selectedDocument.id, { title: event.target.value })
                      }
                      value={selectedDocument.title}
                    />
                    <Textarea
                      className="min-h-32"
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

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="border border-line bg-paper p-4">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Words</div>
                    <div className="mt-3 font-serif text-4xl">{totalWords}</div>
                  </div>
                  <div className="border border-line bg-paper p-4">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Sections</div>
                    <div className="mt-3 font-serif text-4xl">{selectedDocument.sections.length}</div>
                  </div>
                  <div className="border border-line bg-paper p-4">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Open comments</div>
                    <div className="mt-3 font-serif text-4xl">
                      {deferredComments.filter((comment) => comment.status === "open").length}
                    </div>
                  </div>
                </div>

                <div className="border border-line bg-paper p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Danger zone</div>
                  <div className="mt-4 space-y-3">
                    <Button
                      onClick={() => {
                        deleteDocument(selectedDocument.id);
                        router.push(`/app/folders/${selectedFolder.id}`);
                      }}
                      type="button"
                      variant="ghost"
                    >
                      Delete current draft
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {inspectorTab === "revision" ? (
              <div className="space-y-4">
                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                      Selection comment
                    </div>
                    <Pill tone={settings.autoGenerateSuggestions ? "sage" : "muted"}>
                      {settings.autoGenerateSuggestions ? "Instant revision" : "Batch revision"}
                    </Pill>
                  </div>
                  <div className="mt-4 space-y-3">
                    <div className="border border-dashed border-line bg-paper-2 px-3 py-3 text-sm leading-7 text-muted">
                      {selection ? selection.text : "Select a passage in polish mode to attach a targeted comment."}
                    </div>
                    <Textarea
                      className="min-h-24"
                      onChange={(event) => setSelectionInstruction(event.target.value)}
                      placeholder="Make this sharper. Less abstract. Tie it back to the thesis."
                      value={selectionInstruction}
                    />
                    <Button
                      className="w-full"
                      disabled={!selection || !selectionInstruction.trim() || busyTask !== null}
                      onClick={createCommentFromSelection}
                      type="button"
                      variant="ink"
                    >
                      {busyTask && selection ? "Generating..." : "Create comment"}
                    </Button>
                  </div>
                </div>

                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] uppercase tracking-[0.18em] text-muted">Revision settings</div>
                    <Button
                      onClick={() =>
                        updateRevisionSettings({
                          autoGenerateSuggestions: !settings.autoGenerateSuggestions,
                        })
                      }
                      type="button"
                    >
                      Toggle mode
                    </Button>
                  </div>
                  <div className="mt-4 space-y-3">
                    <div className="text-sm text-muted">
                      Auto-generate suggestions on comment submit: {settings.autoGenerateSuggestions ? "On" : "Off"}
                    </div>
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

                <div className="space-y-3">
                  {deferredComments.map((comment) => {
                    const commentSuggestions = documentSuggestions
                      .filter((suggestion) => suggestion.commentId === comment.id)
                      .sort((left, right) => left.index - right.index);

                    return (
                      <article key={comment.id} className="border border-line bg-paper p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">
                              {comment.origin === "ai" ? "AI review" : "User comment"}
                            </div>
                            <div className="mt-2 text-sm leading-7 text-muted">{comment.diagnosis}</div>
                          </div>
                          <Pill tone={comment.origin === "ai" ? "rose" : "sky"}>
                            {comment.status}
                          </Pill>
                        </div>
                        <div className="mt-4 border border-dashed border-line bg-paper-2 px-3 py-3 text-sm leading-7">
                          {comment.anchor.selectedText}
                        </div>
                        <div className="mt-4 text-sm leading-7">{comment.instruction}</div>

                        <div className="mt-4 space-y-3">
                          {commentSuggestions.length ? (
                            commentSuggestions.map((suggestion) => (
                              <div key={suggestion.id} className="border border-line bg-paper-2 p-3">
                                <div className="text-[11px] uppercase tracking-[0.16em] text-muted">
                                  {suggestion.label}
                                </div>
                                <div className="mt-3 font-serif text-[18px] leading-8">{suggestion.content}</div>
                                <div className="mt-3 text-sm leading-7 text-muted">{suggestion.rationale}</div>
                                <div className="mt-4 flex gap-2">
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
              </div>
            ) : null}

            {inspectorTab === "ai" ? (
              <div className="space-y-4">
                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                    <Sparkles className="size-4" />
                    Freeform to structure
                  </div>
                  <Textarea
                    className="mt-4 min-h-32"
                    onChange={(event) => setImportInput(event.target.value)}
                    placeholder="Paste rough notes, a transcript, or a loose draft."
                    value={importInput}
                  />
                  <div className="mt-4 flex gap-2">
                    <Button
                      disabled={busyTask === "outline"}
                      onClick={generateOutline}
                      type="button"
                      variant="ink"
                    >
                      Generate outline
                    </Button>
                  </div>
                  {outlinePreview ? (
                    <div className="mt-4 space-y-3 border border-line bg-paper-2 p-4">
                      <div className="font-serif text-2xl">{outlinePreview.title}</div>
                      <div className="text-sm leading-7 text-muted">{outlinePreview.thesis}</div>
                      <div className="flex flex-wrap gap-2">
                        {outlinePreview.tone.map((tone) => (
                          <Pill key={tone}>{tone}</Pill>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button onClick={() => applyOutlinePreview("current")} type="button" variant="ink">
                          Apply to current draft
                        </Button>
                        <Button onClick={() => applyOutlinePreview("new")} type="button">
                          Create as new draft
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                    <WandSparkles className="size-4" />
                    Structure lab
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      disabled={busyTask === "structure"}
                      onClick={refineStructure}
                      type="button"
                      variant="ink"
                    >
                      Refine structure
                    </Button>
                    <Button
                      disabled={busyTask === "labels"}
                      onClick={refreshLabels}
                      type="button"
                    >
                      Refresh labels
                    </Button>
                  </div>
                  {structurePreview ? (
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
                  ) : null}
                </div>

                <div className="border border-line bg-paper p-4">
                  <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-muted">
                    <RefreshCw className="size-4" />
                    Editorial review
                  </div>
                  <p className="mt-4 text-sm leading-7 text-muted">
                    Ask AI to review the current document and attach targeted comments with rewrite options.
                  </p>
                  <div className="mt-4">
                    <Button
                      disabled={busyTask === "review"}
                      onClick={reviewWholeDocument}
                      type="button"
                      variant="ink"
                    >
                      Review document
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      {isNavigating ? (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-line bg-paper px-4 py-2 text-[11px] uppercase tracking-[0.18em] text-muted">
          Navigating
        </div>
      ) : null}
    </main>
  );
}
