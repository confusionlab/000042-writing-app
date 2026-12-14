"use client";

import { applyPatches, enablePatches, produceWithPatches, type Patch } from "immer";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

import { pointToParagraph, reanchorCommentAnchor, replaceParagraphRange, reorderList } from "@/lib/domain/editor";
import {
  DEFAULT_DOCUMENT_TITLE,
  type CommentThread,
  type Folder,
  type PointColor,
  activateBeatVariation,
  activatePointVariation,
  activateSectionVariation,
  clonePoint,
  pickPointColor,
  createBeatVariation,
  createPointVariation,
  createSectionVariation,
  type RevisionSettings,
  renameBeatVariation,
  renamePointVariation,
  renameSectionVariation,
  type Suggestion,
  synchronizeDocumentVariations,
  type WritingDocument,
  createDocument,
  createFolder as createFolderRecord,
  createEmptyBeat,
  createEmptyPoint,
  createEmptySection,
  normalizeWorkspaceSnapshot,
  stampNow,
  type WorkspaceSnapshot,
  WORKSPACE_SNAPSHOT_VERSION,
  workspaceSnapshotSchema,
} from "@/lib/domain/schema";
import { createId } from "@/lib/utils";

enablePatches();

const HISTORY_LIMIT = 100;
const HISTORY_GROUP_WINDOW_MS = 1_200;
const PERSIST_FLUSH_DELAY_MS = 250;

type DocumentMetaPatch = Partial<Pick<WritingDocument, "thesis" | "title" | "tone">>;

type WorkspaceDataState = Pick<
  WorkspaceSnapshot,
  "comments" | "documents" | "folders" | "settings" | "suggestions" | "version"
>;

type WorkspaceHistoryEntry = {
  inversePatches: Patch[];
  patches: Patch[];
  redoCommentRestore: WorkspaceHistoryCommentRestore | null;
  redoSelection: WorkspaceHistorySelection | null;
  undoCommentRestore: WorkspaceHistoryCommentRestore | null;
  undoSelection: WorkspaceHistorySelection | null;
};

type WorkspaceHistoryGroup = {
  key: string;
  timestamp: number;
};

type WorkspaceHistorySelection = {
  end: number;
  start: number;
  target: string;
};

type WorkspaceHistoryCommentRestore = {
  commentId: string;
  pointId: string;
};

type WorkspaceHistorySelections = {
  redoSelection: WorkspaceHistorySelection | null;
  undoSelection: WorkspaceHistorySelection | null;
};

type WorkspaceHistoryOptions = {
  groupKey?: string;
  historyCommentRestore?: {
    redo: WorkspaceHistoryCommentRestore | null;
    undo: WorkspaceHistoryCommentRestore | null;
  };
  historySelections?: WorkspaceHistorySelections;
  historyTarget?: string;
};

type DocumentTitleUpdateOptions = {
  normalize?: boolean;
};

type DocumentMetaUpdateOptions = {
  historyGroupKey?: string;
  historyTarget?: string;
};

type SaveCommentOptions = {
  history?: boolean;
  historyCommentRestore?: {
    redo: WorkspaceHistoryCommentRestore | null;
    undo: WorkspaceHistoryCommentRestore | null;
  };
  historySelections?: WorkspaceHistorySelections;
  historyTarget?: string;
};

function createInitialWorkspace(): WorkspaceSnapshot {
  return normalizeWorkspaceSnapshot(
    workspaceSnapshotSchema.parse({
      comments: [],
      documents: [],
      folders: [createFolderRecord("Workspace", "sage")],
      settings: {
        autoGenerateSuggestions: true,
        optionsPerComment: 3,
        preferredModel: "google/gemini-2.5-flash-lite",
      },
      suggestions: [],
      version: WORKSPACE_SNAPSHOT_VERSION,
    }),
  );
}

function parseWorkspaceSnapshot(value: Partial<WorkspaceSnapshot> | undefined): WorkspaceSnapshot {
  return normalizeWorkspaceSnapshot({
    comments: value?.comments ?? [],
    documents: value?.documents ?? [],
    folders: value?.folders ?? [],
    settings: value?.settings ?? {
      autoGenerateSuggestions: true,
      optionsPerComment: 3,
      preferredModel: "google/gemini-2.5-flash-lite",
    },
    suggestions: value?.suggestions ?? [],
    version: WORKSPACE_SNAPSHOT_VERSION,
  } as WorkspaceSnapshot);
}

function touchDocument(document: WritingDocument) {
  synchronizeDocumentVariations(document);
  document.updatedAt = stampNow();
}

function snapshotFromState(state: WorkspaceDataState): WorkspaceSnapshot {
  return {
    comments: state.comments,
    documents: state.documents,
    folders: state.folders,
    settings: state.settings,
    suggestions: state.suggestions,
    version: state.version,
  };
}

function cloneWorkspaceSnapshot(state: WorkspaceDataState): WorkspaceSnapshot {
  return workspaceSnapshotSchema.parse(snapshotFromState(state));
}

function trimHistory(entries: WorkspaceHistoryEntry[]) {
  if (entries.length <= HISTORY_LIMIT) {
    return entries;
  }

  return entries.slice(entries.length - HISTORY_LIMIT);
}

function isCurrentPointVariationComment(
  comment: Pick<CommentThread, "pointId" | "pointVariationId">,
  pointId: string,
  pointVariationId: string,
) {
  return comment.pointId === pointId && comment.pointVariationId === pointVariationId;
}

function hasCommentsForPoint(
  state: WorkspaceDataState,
  documentId: string,
  pointId: string,
  pointVariationId: string,
) {
  return state.comments.some(
    (comment) =>
      comment.documentId === documentId &&
      isCurrentPointVariationComment(comment, pointId, pointVariationId),
  );
}

function createDebouncedStateStorage(baseStorage: Storage): StateStorage {
  const pendingValues = new Map<string, string>();
  const timers = new Map<string, number>();

  const flush = (name: string) => {
    const pendingValue = pendingValues.get(name);

    if (pendingValue === undefined) {
      return;
    }

    pendingValues.delete(name);

    const timer = timers.get(name);

    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.delete(name);
    }

    baseStorage.setItem(name, pendingValue);
  };

  if (typeof window !== "undefined") {
    const flushAll = () => {
      Array.from(pendingValues.keys()).forEach((name) => {
        flush(name);
      });
    };

    window.addEventListener("pagehide", flushAll);
    window.addEventListener("beforeunload", flushAll);
  }

  return {
    getItem: (name) => pendingValues.get(name) ?? baseStorage.getItem(name),
    removeItem: (name) => {
      pendingValues.delete(name);

      const timer = timers.get(name);

      if (timer !== undefined) {
        window.clearTimeout(timer);
        timers.delete(name);
      }

      baseStorage.removeItem(name);
    },
    setItem: (name, value) => {
      pendingValues.set(name, value);

      const existingTimer = timers.get(name);

      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }

      timers.set(
        name,
        window.setTimeout(() => {
          flush(name);
        }, PERSIST_FLUSH_DELAY_MS),
      );
    },
  };
}

function mergeHistoryEntry(
  previousEntry: WorkspaceHistoryEntry,
  nextEntry: WorkspaceHistoryEntry,
): WorkspaceHistoryEntry {
  return {
    inversePatches: [...nextEntry.inversePatches, ...previousEntry.inversePatches],
    patches: [...previousEntry.patches, ...nextEntry.patches],
    redoCommentRestore: nextEntry.redoCommentRestore,
    redoSelection: nextEntry.redoSelection,
    undoCommentRestore: previousEntry.undoCommentRestore,
    undoSelection: previousEntry.undoSelection,
  };
}

function findDocument(state: WorkspaceDataState, documentId: string) {
  return state.documents.find((document) => document.id === documentId);
}

function findSection(document: WritingDocument, sectionId: string) {
  return document.sections.find((section) => section.id === sectionId);
}

function findPoint(document: WritingDocument, sectionId: string, pointId: string) {
  return findSection(document, sectionId)?.points.find((point) => point.id === pointId);
}

function findDocumentById(state: WorkspaceDataState, documentId: string) {
  return state.documents.find((document) => document.id === documentId);
}

function findSectionById(state: WorkspaceDataState, sectionId: string) {
  for (const document of state.documents) {
    const section = document.sections.find((candidate) => candidate.id === sectionId);

    if (section) {
      return section;
    }
  }

  return null;
}

function findPointById(state: WorkspaceDataState, pointId: string) {
  for (const document of state.documents) {
    for (const section of document.sections) {
      const point = section.points.find((candidate) => candidate.id === pointId);

      if (point) {
        return point;
      }
    }
  }

  return null;
}

function findBeatById(state: WorkspaceDataState, beatId: string) {
  for (const document of state.documents) {
    for (const section of document.sections) {
      for (const point of section.points) {
        const beat = point.beats.find((candidate) => candidate.id === beatId);

        if (beat) {
          return beat;
        }
      }
    }
  }

  return null;
}

function parseVariationHistoryEntityKey(payload: string) {
  const separatorIndex = payload.lastIndexOf(":");

  if (separatorIndex < 0) {
    return {
      id: payload,
      variationId: null,
    };
  }

  return {
    id: payload.slice(0, separatorIndex),
    variationId: payload.slice(separatorIndex + 1) || null,
  };
}

function resolveHistoryTargetText(state: WorkspaceDataState, target: string) {
  if (target.startsWith("document-title:")) {
    return findDocumentById(state, target.slice("document-title:".length))?.title ?? null;
  }

  if (target.startsWith("document-thesis:")) {
    return findDocumentById(state, target.slice("document-thesis:".length))?.thesis ?? null;
  }

  if (target.startsWith("document-tone:")) {
    const payload = target.slice("document-tone:".length);
    const separatorIndex = payload.lastIndexOf(":");

    if (separatorIndex < 0) {
      return null;
    }

    const documentId = payload.slice(0, separatorIndex);
    const toneIndex = Number.parseInt(payload.slice(separatorIndex + 1), 10);

    if (Number.isNaN(toneIndex)) {
      return null;
    }

    return findDocumentById(state, documentId)?.tone[toneIndex] ?? "";
  }

  if (target.startsWith("section:")) {
    const { id, variationId } = parseVariationHistoryEntityKey(target.slice("section:".length));
    const section = findSectionById(state, id);

    if (!section || (variationId && section.activeVariationId !== variationId)) {
      return null;
    }

    return section.title;
  }

  if (target.startsWith("point:")) {
    const { id, variationId } = parseVariationHistoryEntityKey(target.slice("point:".length));
    const point = findPointById(state, id);

    if (!point || (variationId && point.activeVariationId !== variationId)) {
      return null;
    }

    return point.label ?? "";
  }

  if (target.startsWith("beat-body:")) {
    const { id, variationId } = parseVariationHistoryEntityKey(target.slice("beat-body:".length));
    const beat = findBeatById(state, id);

    if (!beat || (variationId && beat.activeVariationId !== variationId)) {
      return null;
    }

    return beat.content;
  }

  if (target.startsWith("beat:")) {
    const { id, variationId } = parseVariationHistoryEntityKey(target.slice("beat:".length));
    const beat = findBeatById(state, id);

    if (!beat || (variationId && beat.activeVariationId !== variationId)) {
      return null;
    }

    return beat.label ?? "";
  }

  if (target.startsWith("polish-point:")) {
    const { id, variationId } = parseVariationHistoryEntityKey(target.slice("polish-point:".length));
    const point = findPointById(state, id);

    if (!point || (variationId && point.activeVariationId !== variationId)) {
      return null;
    }

    return point ? pointToParagraph(point).text : null;
  }

  return null;
}

function deriveHistorySelection(text: string, editEnd: number, target: string): WorkspaceHistorySelection {
  const offset = Math.min(Math.max(editEnd, 0), text.length);

  return {
    end: offset,
    start: offset,
    target,
  };
}

function deriveHistorySelections(
  previousState: WorkspaceDataState,
  nextState: WorkspaceDataState,
  target: string | null,
) {
  if (!target) {
    return {
      redoSelection: null,
      undoSelection: null,
    };
  }

  const previousText = resolveHistoryTargetText(previousState, target);
  const nextText = resolveHistoryTargetText(nextState, target);

  if (previousText == null || nextText == null) {
    return {
      redoSelection: null,
      undoSelection: null,
    };
  }

  const maxSharedPrefix = Math.min(previousText.length, nextText.length);
  let prefixLength = 0;

  while (
    prefixLength < maxSharedPrefix &&
    previousText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  const maxSharedSuffix = Math.min(
    previousText.length - prefixLength,
    nextText.length - prefixLength,
  );

  while (
    suffixLength < maxSharedSuffix &&
    previousText[previousText.length - 1 - suffixLength] ===
      nextText[nextText.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  return {
    redoSelection: deriveHistorySelection(nextText, nextText.length - suffixLength, target),
    undoSelection: deriveHistorySelection(previousText, previousText.length - suffixLength, target),
  };
}

function chooseNearbySafePointColor(
  points: WritingDocument["sections"][number]["points"],
  insertionIndex: number,
): PointColor {
  const nearbyColors = [
    points[insertionIndex - 2]?.color,
    points[insertionIndex - 1]?.color,
    points[insertionIndex]?.color,
    points[insertionIndex + 1]?.color,
  ].filter((color): color is PointColor => Boolean(color));

  return pickPointColor(nearbyColors);
}

function removeCommentsAndSuggestionsForPointVariations(
  state: WorkspaceDataState,
  documentId: string,
  pointTargets: Array<{ pointId: string; pointVariationId: string }>,
) {
  if (pointTargets.length === 0) {
    return;
  }

  const pointKeySet = new Set(pointTargets.map((target) => `${target.pointId}:${target.pointVariationId}`));
  const removedCommentIds = new Set<string>();

  state.comments = state.comments.filter((comment) => {
    if (comment.documentId !== documentId) {
      return true;
    }

    if (!comment.pointVariationId || !pointKeySet.has(`${comment.pointId}:${comment.pointVariationId}`)) {
      return true;
    }

    removedCommentIds.add(comment.id);
    return false;
  });

  state.suggestions = state.suggestions.filter((suggestion) => {
    if (suggestion.documentId !== documentId) {
      return true;
    }

    if (suggestion.pointVariationId && pointKeySet.has(`${suggestion.pointId}:${suggestion.pointVariationId}`)) {
      return false;
    }

    return !removedCommentIds.has(suggestion.commentId);
  });
}

function removeCommentsAndSuggestionsForPointIdsInSectionVariation(
  state: WorkspaceDataState,
  documentId: string,
  sectionVariationId: string,
  pointIds: Set<string>,
) {
  if (pointIds.size === 0) {
    return;
  }

  const removedCommentIds = new Set<string>();

  state.comments = state.comments.filter((comment) => {
    if (comment.documentId !== documentId) {
      return true;
    }

    if (comment.sectionVariationId !== sectionVariationId || !pointIds.has(comment.pointId)) {
      return true;
    }

    removedCommentIds.add(comment.id);
    return false;
  });

  state.suggestions = state.suggestions.filter((suggestion) => {
    if (suggestion.documentId !== documentId) {
      return true;
    }

    if (suggestion.sectionVariationId === sectionVariationId && pointIds.has(suggestion.pointId)) {
      return false;
    }

    return !removedCommentIds.has(suggestion.commentId);
  });
}

function removeCommentsAndSuggestionsForSectionIds(
  state: WorkspaceDataState,
  documentId: string,
  sectionIds: Set<string>,
) {
  if (sectionIds.size === 0) {
    return;
  }

  const removedCommentIds = new Set<string>();

  state.comments = state.comments.filter((comment) => {
    if (comment.documentId !== documentId || !sectionIds.has(comment.sectionId)) {
      return true;
    }

    removedCommentIds.add(comment.id);
    return false;
  });

  state.suggestions = state.suggestions.filter(
    (suggestion) =>
      !removedCommentIds.has(suggestion.commentId) &&
      (suggestion.documentId !== documentId || !sectionIds.has(suggestion.sectionId)),
  );
}

function reanchorCommentsForPointChange(
  state: WorkspaceSnapshot,
  documentId: string,
  pointId: string,
  pointVariationId: string,
  previousPoint: WritingDocument["sections"][number]["points"][number],
  nextPoint: WritingDocument["sections"][number]["points"][number],
  options?: { excludeCommentId?: string },
) {
  const removedCommentIds = new Set<string>();

  state.comments = state.comments.flatMap((comment) => {
    if (
      comment.documentId !== documentId ||
      !isCurrentPointVariationComment(comment, pointId, pointVariationId) ||
      comment.id === options?.excludeCommentId
    ) {
      return [comment];
    }

    const nextAnchor = reanchorCommentAnchor(previousPoint, nextPoint, comment.anchor);

    if (!nextAnchor) {
      removedCommentIds.add(comment.id);
      return [];
    }

    return [
      {
        ...comment,
        anchor: nextAnchor,
        updatedAt: stampNow(),
      },
    ];
  });

  if (removedCommentIds.size === 0) {
    return;
  }

  state.suggestions = state.suggestions.filter((suggestion) => !removedCommentIds.has(suggestion.commentId));
}

function applyWorkspaceHistory(
  state: WorkspaceStore,
  recipe: (snapshot: WorkspaceSnapshot) => void,
  options?: WorkspaceHistoryOptions,
) {
  const currentSnapshot = snapshotFromState(state);
  const [nextSnapshot, patches, inversePatches] = produceWithPatches(currentSnapshot, recipe);

  if (patches.length === 0) {
    return state;
  }

  const nextGroup = options?.groupKey ? { key: options.groupKey, timestamp: Date.now() } : null;
  const previousGroup = state.lastHistoryGroup;
  const shouldMerge =
    nextGroup !== null &&
    previousGroup !== null &&
    previousGroup.key === nextGroup.key &&
    nextGroup.timestamp - previousGroup.timestamp <= HISTORY_GROUP_WINDOW_MS &&
    state.historyPast.length > 0;

  const nextEntry = {
    inversePatches,
    patches,
    ...(options?.historySelections ??
      deriveHistorySelections(
        currentSnapshot,
        nextSnapshot,
        options?.historyTarget ?? state.activeHistoryTarget,
      )),
    redoCommentRestore: options?.historyCommentRestore?.redo ?? null,
    undoCommentRestore: options?.historyCommentRestore?.undo ?? null,
  } satisfies WorkspaceHistoryEntry;

  const nextHistoryPast = shouldMerge
    ? trimHistory([
        ...state.historyPast.slice(0, -1),
        mergeHistoryEntry(state.historyPast[state.historyPast.length - 1]!, nextEntry),
      ])
    : trimHistory([...state.historyPast, nextEntry]);

  return {
    ...state,
    ...nextSnapshot,
    historyFuture: [],
    historyPast: nextHistoryPast,
    lastHistoryGroup: nextGroup,
  } satisfies WorkspaceStore;
}

function restoreWorkspaceFromHistory(state: WorkspaceStore, direction: "undo" | "redo") {
  const currentSnapshot = snapshotFromState(state);

  if (direction === "undo") {
    const entry = state.historyPast[state.historyPast.length - 1];

    if (!entry) {
      return state;
    }

    return {
      ...state,
      activeHistoryTarget: entry.undoSelection?.target ?? null,
      ...normalizeWorkspaceSnapshot(applyPatches(currentSnapshot, entry.inversePatches)),
      historyFuture: [entry, ...state.historyFuture].slice(0, HISTORY_LIMIT),
      historyPast: state.historyPast.slice(0, -1),
      lastHistoryGroup: null,
      pendingHistoryCommentRestore: entry.undoCommentRestore,
      pendingHistorySelection: entry.undoSelection,
    } satisfies WorkspaceStore;
  }

  const entry = state.historyFuture[0];

  if (!entry) {
    return state;
  }

  return {
    ...state,
    activeHistoryTarget: entry.redoSelection?.target ?? null,
    ...normalizeWorkspaceSnapshot(applyPatches(currentSnapshot, entry.patches)),
    historyFuture: state.historyFuture.slice(1),
    historyPast: trimHistory([...state.historyPast, entry]),
    lastHistoryGroup: null,
    pendingHistoryCommentRestore: entry.redoCommentRestore,
    pendingHistorySelection: entry.redoSelection,
  } satisfies WorkspaceStore;
}

function isDescendantFolder(folders: Folder[], folderId: string, candidateParentId: string) {
  let cursor = folders.find((folder) => folder.id === candidateParentId);
  const visited = new Set<string>();

  while (cursor && !visited.has(cursor.id)) {
    if (cursor.id === folderId) {
      return true;
    }

    visited.add(cursor.id);
    cursor = cursor.parentId ? folders.find((folder) => folder.id === cursor?.parentId) : undefined;
  }

  return false;
}

function collectFolderTreeIds(folders: Folder[], folderId: string) {
  const folderIds = new Set<string>();
  const queue = [folderId];

  while (queue.length > 0) {
    const currentFolderId = queue.shift();

    if (!currentFolderId || folderIds.has(currentFolderId)) {
      continue;
    }

    folderIds.add(currentFolderId);

    for (const folder of folders) {
      if (folder.parentId === currentFolderId) {
        queue.push(folder.id);
      }
    }
  }

  return folderIds;
}

function duplicateBeatRecord(
  beat: WritingDocument["sections"][number]["points"][number]["beats"][number],
  maps?: {
    beatIdMap?: Map<string, string>;
    beatVariationIdMap?: Map<string, string>;
  },
) {
  const nextBeatId = maps?.beatIdMap?.get(beat.id) ?? createId("beat");
  const beatVariationIdMap = maps?.beatVariationIdMap ?? new Map<string, string>();
  const nextActiveVariationId =
    beatVariationIdMap.get(beat.activeVariationId) ?? createId("variation");

  if (!beatVariationIdMap.has(beat.activeVariationId)) {
    beatVariationIdMap.set(beat.activeVariationId, nextActiveVariationId);
  }

  return createEmptyBeat({
    activeVariationId: nextActiveVariationId,
    content: beat.content,
    id: nextBeatId,
    label: beat.label,
    labelStatus: beat.labelStatus,
    leadingBreak: beat.leadingBreak,
    variations: beat.variations.map((variation) => {
      const nextVariationId = beatVariationIdMap.get(variation.id) ?? createId("variation");

      if (!beatVariationIdMap.has(variation.id)) {
        beatVariationIdMap.set(variation.id, nextVariationId);
      }

      return {
        ...variation,
        id: nextVariationId,
      };
    }),
  });
}

function duplicatePointRecord(point: WritingDocument["sections"][number]["points"][number]) {
  const pointId = createId("point");
  const pointVariationIdMap = new Map<string, string>();
  const beatIdMap = new Map<string, string>();
  const beatVariationIdMap = new Map<string, string>();

  const registerPointVariationId = (variationId: string) => {
    if (!pointVariationIdMap.has(variationId)) {
      pointVariationIdMap.set(variationId, createId("variation"));
    }
  };

  const registerBeat = (beat: WritingDocument["sections"][number]["points"][number]["beats"][number]) => {
    if (!beatIdMap.has(beat.id)) {
      beatIdMap.set(beat.id, createId("beat"));
    }

    if (!beatVariationIdMap.has(beat.activeVariationId)) {
      beatVariationIdMap.set(beat.activeVariationId, createId("variation"));
    }

    beat.variations.forEach((variation) => {
      if (!beatVariationIdMap.has(variation.id)) {
        beatVariationIdMap.set(variation.id, createId("variation"));
      }
    });
  };

  registerPointVariationId(point.activeVariationId);
  point.variations.forEach((variation) => {
    registerPointVariationId(variation.id);
    variation.beats.forEach(registerBeat);
  });
  point.beats.forEach(registerBeat);

  return createEmptyPoint({
    activeVariationId: pointVariationIdMap.get(point.activeVariationId),
    beats: point.beats.map((beat) => duplicateBeatRecord(beat, { beatIdMap, beatVariationIdMap })),
    color: point.color,
    id: pointId,
    label: point.label,
    labelStatus: point.labelStatus,
    variations: point.variations.map((variation) => ({
      ...variation,
      beats: variation.beats.map((beat) => duplicateBeatRecord(beat, { beatIdMap, beatVariationIdMap })),
      id: pointVariationIdMap.get(variation.id) ?? createId("variation"),
    })),
  });
}

function duplicateSectionRecord(section: WritingDocument["sections"][number]) {
  const sectionId = createId("section");
  const sectionVariationIdMap = new Map<string, string>();
  const pointRecordMap = new Map<string, ReturnType<typeof duplicatePointRecord>>();

  const registerSectionVariationId = (variationId: string) => {
    if (!sectionVariationIdMap.has(variationId)) {
      sectionVariationIdMap.set(variationId, createId("variation"));
    }
  };

  const ensurePointRecord = (point: WritingDocument["sections"][number]["points"][number]) => {
    const existing = pointRecordMap.get(point.id);

    if (existing) {
      return existing;
    }

    const duplicated = duplicatePointRecord(point);
    pointRecordMap.set(point.id, duplicated);
    return duplicated;
  };

  registerSectionVariationId(section.activeVariationId);
  section.variations.forEach((variation) => {
    registerSectionVariationId(variation.id);
    variation.points.forEach(ensurePointRecord);
  });
  section.points.forEach(ensurePointRecord);

  return createEmptySection({
    activeVariationId: sectionVariationIdMap.get(section.activeVariationId),
    id: sectionId,
    points: section.points.map((point) => clonePoint(ensurePointRecord(point))),
    title: section.title,
    variations: section.variations.map((variation) => ({
      id: sectionVariationIdMap.get(variation.id) ?? createId("variation"),
      name: variation.name,
      points: variation.points.map((point) => clonePoint(ensurePointRecord(point))),
      title: variation.title,
    })),
  });
}

function findWorkspaceRootFolder(folders: Folder[]) {
  return folders.find((folder) => !folder.parentId) ?? null;
}

function findNearestRestorableFolder(folders: Folder[], folderId: string | undefined) {
  let cursorId = folderId;
  const visited = new Set<string>();

  while (cursorId && !visited.has(cursorId)) {
    const folder = folders.find((candidate) => candidate.id === cursorId);

    if (!folder) {
      break;
    }

    if (!folder.trashedAt) {
      return folder;
    }

    visited.add(cursorId);
    cursorId = folder.parentId;
  }

  return findWorkspaceRootFolder(folders);
}

type WorkspaceStore = WorkspaceSnapshot & {
  acceptSuggestion: (suggestionId: string) => void;
  activeHistoryTarget: string | null;
  addBeat: (documentId: string, sectionId: string, pointId: string) => string | null;
  insertBeatAfter: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
  ) => string | null;
  insertPointAfter: (
    documentId: string,
    sectionId: string,
    pointId: string,
  ) => string | null;
  insertSectionAfter: (documentId: string, sectionId: string) => string | null;
  duplicateBeats: (documentId: string, beatIds: string[]) => string[];
  duplicatePoints: (documentId: string, pointIds: string[]) => string[];
  duplicateSections: (documentId: string, sectionIds: string[]) => string[];
  createBeatVariation: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
  ) => string | null;
  createPointVariation: (documentId: string, sectionId: string, pointId: string) => string | null;
  createSectionVariation: (documentId: string, sectionId: string) => string | null;
  removeBeats: (documentId: string, beatIds: string[]) => boolean;
  removePoint: (documentId: string, sectionId: string, pointId: string) => boolean;
  removePoints: (documentId: string, pointIds: string[]) => boolean;
  removeSection: (documentId: string, sectionId: string) => boolean;
  removeSections: (documentId: string, sectionIds: string[]) => boolean;
  removeBeat: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
  ) => boolean;
  addPoint: (documentId: string, sectionId: string) => string | null;
  addSection: (documentId: string) => string | null;
  createDocument: (folderId: string, preset?: Partial<WritingDocument>) => string;
  createFolder: (name: string, options?: { description?: string; parentId?: string }) => string;
  deleteDocument: (documentId: string) => void;
  deleteFolder: (folderId: string) => void;
  hydrated: boolean;
  historyFuture: WorkspaceHistoryEntry[];
  historyPast: WorkspaceHistoryEntry[];
  lastHistoryGroup: WorkspaceHistoryGroup | null;
  pendingHistoryCommentRestore: WorkspaceHistoryCommentRestore | null;
  markHydrated: () => void;
  pendingHistorySelection: WorkspaceHistorySelection | null;
  moveDocument: (documentId: string, folderId: string) => void;
  moveFolder: (folderId: string, parentId: string) => void;
  renameFolder: (folderId: string, name: string) => void;
  replaceWorkspace: (snapshot: WorkspaceSnapshot) => void;
  applySuggestionAsVariation: (suggestionId: string) => string | null;
  replaceDocument: (documentId: string, nextDocument: WritingDocument) => void;
  replacePoint: (
    documentId: string,
    sectionId: string,
    pointId: string,
    recipe: (point: WritingDocument["sections"][number]["points"][number]) => WritingDocument["sections"][number]["points"][number],
  ) => void;
  reorderBeats: (
    documentId: string,
    sectionId: string,
    pointId: string,
    activeIndex: number,
    overIndex: number,
  ) => void;
  moveBeat: (
    documentId: string,
    sourceSectionId: string,
    sourcePointId: string,
    targetSectionId: string,
    targetPointId: string,
    beatId: string,
    targetIndex: number,
  ) => void;
  moveBeats: (documentId: string, beatIds: string[], targetPointId: string, targetIndex: number) => void;
  movePoint: (
    documentId: string,
    sourceSectionId: string,
    targetSectionId: string,
    pointId: string,
    targetIndex: number,
  ) => void;
  movePoints: (documentId: string, pointIds: string[], targetSectionId: string, targetIndex: number) => void;
  moveSections: (documentId: string, sectionIds: string[], targetIndex: number) => void;
  reorderPoints: (documentId: string, sectionId: string, activeIndex: number, overIndex: number) => void;
  reorderSections: (documentId: string, activeIndex: number, overIndex: number) => void;
  resetWorkspace: () => void;
  restoreDocument: (documentId: string) => void;
  restoreFolder: (folderId: string) => void;
  redo: () => boolean;
  removeComment: (commentId: string) => void;
  resetHistoryMerge: () => void;
  setActiveHistoryTarget: (target: string | null) => void;
  saveComment: (comment: CommentThread, options?: SaveCommentOptions) => void;
  saveSuggestions: (commentId: string, suggestions: Suggestion[]) => void;
  takePendingHistorySelection: () => WorkspaceHistorySelection | null;
  takePendingHistoryCommentRestore: () => WorkspaceHistoryCommentRestore | null;
  undo: () => boolean;
  renameBeatVariation: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
    variationId: string,
    name: string,
  ) => void;
  renamePointVariation: (
    documentId: string,
    sectionId: string,
    pointId: string,
    variationId: string,
    name: string,
  ) => void;
  renameSectionVariation: (
    documentId: string,
    sectionId: string,
    variationId: string,
    name: string,
  ) => void;
  switchBeatVariation: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
    variationId: string,
  ) => void;
  switchPointVariation: (
    documentId: string,
    sectionId: string,
    pointId: string,
    variationId: string,
  ) => void;
  switchSectionVariation: (documentId: string, sectionId: string, variationId: string) => void;
  updateBeat: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
    patch: Partial<WritingDocument["sections"][number]["points"][number]["beats"][number]>,
  ) => void;
  updateDocumentMeta: (
    documentId: string,
    patch: DocumentMetaPatch,
    options?: DocumentMetaUpdateOptions,
  ) => void;
  updateDocumentTitle: (
    documentId: string,
    title: string,
    options?: DocumentTitleUpdateOptions,
  ) => void;
  updatePointLabel: (documentId: string, sectionId: string, pointId: string, label: string) => void;
  updatePointColor: (documentId: string, sectionId: string, pointId: string, color: PointColor) => void;
  updateRevisionSettings: (patch: Partial<RevisionSettings>) => void;
  updateSectionTitle: (documentId: string, sectionId: string, title: string) => void;
};

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set, get): WorkspaceStore => {
      const updateWorkspace = (
        recipe: (snapshot: WorkspaceSnapshot) => void,
        options?: WorkspaceHistoryOptions,
      ) => set((state) => applyWorkspaceHistory(state, recipe, options));

      return {
        ...createInitialWorkspace(),
        activeHistoryTarget: null as string | null,
        historyFuture: [] as WorkspaceHistoryEntry[],
        historyPast: [] as WorkspaceHistoryEntry[],
        lastHistoryGroup: null as WorkspaceHistoryGroup | null,
        pendingHistoryCommentRestore: null as WorkspaceHistoryCommentRestore | null,
        pendingHistorySelection: null as WorkspaceHistorySelection | null,
        acceptSuggestion: (suggestionId) => {
          const snapshot = get();
          const suggestion = snapshot.suggestions.find((item) => item.id === suggestionId);
          const comment = suggestion
            ? snapshot.comments.find((item) => item.id === suggestion.commentId)
            : null;

          updateWorkspace(
            (state) => {
              const currentSuggestion = state.suggestions.find((item) => item.id === suggestionId);

              if (!currentSuggestion) {
                return;
              }

              const currentComment = state.comments.find((item) => item.id === currentSuggestion.commentId);
              const document = findDocument(state, currentSuggestion.documentId);

              if (!currentComment || !document) {
                return;
              }

              const point = findPoint(document, currentSuggestion.sectionId, currentSuggestion.pointId);

              if (
                !point ||
                currentComment.pointVariationId !== point.activeVariationId ||
                currentSuggestion.pointVariationId !== point.activeVariationId
              ) {
                return;
              }

              const previousPoint = clonePoint(point);

              const nextPoint = replaceParagraphRange(
                point,
                currentComment.anchor.start,
                currentComment.anchor.end,
                currentSuggestion.content,
              );
              const section = findSection(document, currentSuggestion.sectionId);

              if (!section) {
                return;
              }

              section.points = section.points.map((item) => (item.id === point.id ? nextPoint : item));
              reanchorCommentsForPointChange(
                state,
                currentSuggestion.documentId,
                point.id,
                point.activeVariationId,
                previousPoint,
                nextPoint,
                {
                  excludeCommentId: currentComment.id,
                },
              );
              touchDocument(document);
              currentComment.status = "accepted";
              currentComment.updatedAt = stampNow();
              state.suggestions = state.suggestions.map((item) =>
                item.commentId === currentSuggestion.commentId
                  ? {
                      ...item,
                      status: item.id === currentSuggestion.id ? "accepted" : "rejected",
                    }
                  : item,
              );
            },
            suggestion && comment
              ? {
                  historyCommentRestore: {
                    redo: null,
                    undo: {
                      commentId: comment.id,
                      pointId: comment.pointId,
                    },
                  },
                  historySelections: {
                    redoSelection: {
                      end: comment.anchor.start + suggestion.content.length,
                      start: comment.anchor.start,
                      target: `polish-point:${comment.pointId}:${comment.pointVariationId ?? ""}`,
                    },
                    undoSelection: {
                      end: comment.anchor.end,
                      start: comment.anchor.start,
                      target: `polish-point:${comment.pointId}:${comment.pointVariationId ?? ""}`,
                    },
                  },
                }
              : undefined,
          );
        },
        applySuggestionAsVariation: (suggestionId) => {
          let nextVariationId: string | null = null;

          updateWorkspace((state) => {
            const suggestion = state.suggestions.find((item) => item.id === suggestionId);
            const comment = suggestion
              ? state.comments.find((item) => item.id === suggestion.commentId)
              : null;
            const document = suggestion ? findDocument(state, suggestion.documentId) : null;

            if (!suggestion || !comment || !document) {
              return;
            }

            const point = findPoint(document, suggestion.sectionId, suggestion.pointId);
            const section = findSection(document, suggestion.sectionId);

            if (
              !point ||
              !section ||
              comment.pointVariationId !== point.activeVariationId ||
              suggestion.pointVariationId !== point.activeVariationId
            ) {
              return;
            }

            nextVariationId = createPointVariation(point);
            const nextPoint = replaceParagraphRange(
              point,
              comment.anchor.start,
              comment.anchor.end,
              suggestion.content,
            );

            section.points = section.points.map((item) => (item.id === point.id ? nextPoint : item));
            touchDocument(document);
          });

          return nextVariationId;
        },
        createBeatVariation: (documentId, sectionId, pointId, beatId) => {
          let nextVariationId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;
            const beat = point?.beats.find((item) => item.id === beatId);

            if (!document || document.trashedAt || !point || !beat) {
              return;
            }

            nextVariationId = createBeatVariation(beat);
            touchDocument(document);
          });

          return nextVariationId;
        },
        createPointVariation: (documentId, sectionId, pointId) => {
          let nextVariationId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            nextVariationId = createPointVariation(point);
            touchDocument(document);
          });

          return nextVariationId;
        },
        createSectionVariation: (documentId, sectionId) => {
          let nextVariationId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            nextVariationId = createSectionVariation(section);
            touchDocument(document);
          });

          return nextVariationId;
        },
        addBeat: (documentId, sectionId, pointId) => {
          let nextBeatId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            const nextBeat = createEmptyBeat();
            point.beats.push(nextBeat);
            nextBeatId = nextBeat.id;
            touchDocument(document);
          });

          return nextBeatId;
        },
        insertBeatAfter: (documentId, sectionId, pointId, beatId) => {
          let nextBeatId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            const currentBeatIndex = point.beats.findIndex((beat) => beat.id === beatId);

            if (currentBeatIndex < 0) {
              return;
            }

            const nextBeat = createEmptyBeat();
            point.beats.splice(currentBeatIndex + 1, 0, nextBeat);
            nextBeatId = nextBeat.id;
            touchDocument(document);
          });

          return nextBeatId;
        },
        insertPointAfter: (documentId, sectionId, pointId) => {
          let nextPointId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            const currentPointIndex = section.points.findIndex((point) => point.id === pointId);

            if (currentPointIndex < 0) {
              return;
            }

            const insertionIndex = currentPointIndex + 1;
            const nextPoint = createEmptyPoint({
              color: chooseNearbySafePointColor(section.points, insertionIndex),
            });
            section.points.splice(insertionIndex, 0, nextPoint);
            nextPointId = nextPoint.id;
            touchDocument(document);
          });

          return nextPointId;
        },
        insertSectionAfter: (documentId, sectionId) => {
          let nextSectionId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const currentSectionIndex = document.sections.findIndex((section) => section.id === sectionId);

            if (currentSectionIndex < 0) {
              return;
            }

            const nextSection = createEmptySection();
            document.sections.splice(currentSectionIndex + 1, 0, nextSection);
            nextSectionId = nextSection.id;
            touchDocument(document);
          });

          return nextSectionId;
        },
        duplicateBeats: (documentId, beatIds) => {
          const targetIds = new Set(beatIds);
          const duplicatedIds: string[] = [];

          if (targetIds.size === 0) {
            return duplicatedIds;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            let changed = false;

            if (!document || document.trashedAt) {
              return;
            }

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                const nextBeats = point.beats.flatMap((beat) => {
                  if (!targetIds.has(beat.id)) {
                    return [beat];
                  }

                  const duplicate = duplicateBeatRecord(beat);
                  duplicatedIds.push(duplicate.id);
                  changed = true;

                  return [beat, duplicate];
                });

                point.beats = nextBeats;
              });
            });

            if (!changed) {
              return;
            }

            touchDocument(document);
          });

          return duplicatedIds;
        },
        duplicatePoints: (documentId, pointIds) => {
          const targetIds = new Set(pointIds);
          const duplicatedIds: string[] = [];

          if (targetIds.size === 0) {
            return duplicatedIds;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            let changed = false;

            if (!document || document.trashedAt) {
              return;
            }

            document.sections.forEach((section) => {
              const nextPoints = section.points.flatMap((point) => {
                if (!targetIds.has(point.id)) {
                  return [point];
                }

                const duplicate = duplicatePointRecord(point);
                duplicatedIds.push(duplicate.id);
                changed = true;

                return [point, duplicate];
              });

              section.points = nextPoints;
            });

            if (!changed) {
              return;
            }

            touchDocument(document);
          });

          return duplicatedIds;
        },
        duplicateSections: (documentId, sectionIds) => {
          const targetIds = new Set(sectionIds);
          const duplicatedIds: string[] = [];

          if (targetIds.size === 0) {
            return duplicatedIds;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const nextSections = document.sections.flatMap((section) => {
              if (!targetIds.has(section.id)) {
                return [section];
              }

              const duplicate = duplicateSectionRecord(section);
              duplicatedIds.push(duplicate.id);

              return [section, duplicate];
            });

            if (nextSections.length === document.sections.length) {
              return;
            }

            document.sections = nextSections;
            touchDocument(document);
          });

          return duplicatedIds;
        },
        removeBeats: (documentId, beatIds) => {
          const targetIds = new Set(beatIds);
          let removed = false;

          if (targetIds.size === 0) {
            return removed;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const affectedPointTargets = new Map<string, { pointId: string; pointVariationId: string }>();

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                const nextBeats = point.beats.filter((beat) => !targetIds.has(beat.id));

                if (nextBeats.length === point.beats.length) {
                  return;
                }

                point.beats = nextBeats;

                if (point.beats.length === 0) {
                  point.beats.push(createEmptyBeat());
                }

                affectedPointTargets.set(point.id, {
                  pointId: point.id,
                  pointVariationId: point.activeVariationId,
                });
                removed = true;
              });
            });

            if (!removed) {
              return;
            }

            removeCommentsAndSuggestionsForPointVariations(
              state,
              documentId,
              Array.from(affectedPointTargets.values()),
            );
            touchDocument(document);
          });

          return removed;
        },
        removePoint: (documentId, sectionId, pointId) => {
          let removed = false;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            const nextPoints = section.points.filter((point) => point.id !== pointId);

            if (nextPoints.length === section.points.length) {
              return;
            }

            section.points = nextPoints;
            removeCommentsAndSuggestionsForPointIdsInSectionVariation(
              state,
              documentId,
              section.activeVariationId,
              new Set([pointId]),
            );
            removed = true;
            touchDocument(document);
          });

          return removed;
        },
        removePoints: (documentId, pointIds) => {
          const targetIds = new Set(pointIds);
          let removed = false;

          if (targetIds.size === 0) {
            return removed;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const removedPointIdsBySectionVariation = new Map<string, Set<string>>();

            if (!document || document.trashedAt) {
              return;
            }

            document.sections.forEach((section) => {
              const removedPointIds = new Set(
                section.points.filter((point) => targetIds.has(point.id)).map((point) => point.id),
              );
              const nextPoints = section.points.filter((point) => !targetIds.has(point.id));

              if (nextPoints.length === section.points.length) {
                return;
              }

              removedPointIdsBySectionVariation.set(section.activeVariationId, removedPointIds);

              section.points = nextPoints;

              if (section.points.length === 0) {
                section.points.push(
                  createEmptyPoint({
                    color: chooseNearbySafePointColor(section.points, 0),
                  }),
                );
              }

              removed = true;
            });

            if (!removed) {
              return;
            }

            removedPointIdsBySectionVariation.forEach((removedPointIdsInSection, sectionVariationId) => {
              removeCommentsAndSuggestionsForPointIdsInSectionVariation(
                state,
                documentId,
                sectionVariationId,
                removedPointIdsInSection,
              );
            });
            touchDocument(document);
          });

          return removed;
        },
        removeSection: (documentId, sectionId) => {
          let removed = false;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            const nextSections = document.sections.filter((item) => item.id !== sectionId);

            if (nextSections.length === document.sections.length) {
              return;
            }

            document.sections = nextSections;
            removeCommentsAndSuggestionsForSectionIds(state, documentId, new Set([sectionId]));
            removed = true;
            touchDocument(document);
          });

          return removed;
        },
        removeSections: (documentId, sectionIds) => {
          const targetIds = new Set(sectionIds);
          let removed = false;

          if (targetIds.size === 0) {
            return removed;
          }

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const nextSections = document.sections.filter((section) => !targetIds.has(section.id));

            if (nextSections.length === document.sections.length) {
              return;
            }

            document.sections = nextSections;
            removeCommentsAndSuggestionsForSectionIds(state, documentId, targetIds);
            removed = true;
            touchDocument(document);
          });

          return removed;
        },
        removeBeat: (documentId, sectionId, pointId, beatId) => {
          let removed = false;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            const nextBeats = point.beats.filter((beat) => beat.id !== beatId);

            if (nextBeats.length === point.beats.length) {
              return;
            }

            point.beats = nextBeats;
            removeCommentsAndSuggestionsForPointVariations(state, documentId, [
              {
                pointId,
                pointVariationId: point.activeVariationId,
              },
            ]);
            removed = true;
            touchDocument(document);
          });

          return removed;
        },
        addPoint: (documentId, sectionId) => {
          let nextPointId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            const nextPoint = createEmptyPoint({
              color: chooseNearbySafePointColor(section.points, section.points.length),
            });
            section.points.push(nextPoint);
            nextPointId = nextPoint.id;
            touchDocument(document);
          });

          return nextPointId;
        },
        addSection: (documentId) => {
          let nextSectionId: string | null = null;

          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const nextSection = createEmptySection();
            document.sections.push(nextSection);
            nextSectionId = nextSection.id;
            touchDocument(document);
          });

          return nextSectionId;
        },
        createDocument: (folderId, preset) => {
          const document = createDocument(folderId, preset);

          updateWorkspace((state) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || folder.trashedAt) {
              return;
            }

            state.documents.unshift(document);
          });

          return document.id;
        },
        createFolder: (name, options) => {
          const folder = createFolderRecord(name, "sage", options) satisfies Folder;

          updateWorkspace((state) => {
            const parentFolder = options?.parentId
              ? state.folders.find((item) => item.id === options.parentId)
              : undefined;

            if (options?.parentId && (!parentFolder || parentFolder.trashedAt)) {
              return;
            }

            state.folders.unshift(folder);
          });

          return folder.id;
        },
        deleteDocument: (documentId) =>
          updateWorkspace((state) => {
            const document = state.documents.find((item) => item.id === documentId);

            if (!document || document.trashedAt) {
              return;
            }

            document.trashedAt = stampNow();
            touchDocument(document);
          }),
        deleteFolder: (folderId) =>
          updateWorkspace((state) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || !folder.parentId) {
              return;
            }

            const folderIdsToDelete = collectFolderTreeIds(state.folders, folderId);
            const trashedAt = stampNow();

            for (const item of state.folders) {
              if (folderIdsToDelete.has(item.id)) {
                item.trashedAt = trashedAt;
                item.updatedAt = trashedAt;
              }
            }

            for (const document of state.documents) {
              if (folderIdsToDelete.has(document.folderId)) {
                document.trashedAt = trashedAt;
                document.updatedAt = trashedAt;
              }
            }
          }),
        hydrated: false,
        markHydrated: () => set({ hydrated: true }),
        moveDocument: (documentId, folderId) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const targetFolder = state.folders.find((item) => item.id === folderId);

            if (
              !document ||
              document.trashedAt ||
              !targetFolder ||
              targetFolder.trashedAt ||
              document.folderId === folderId
            ) {
              return;
            }

            document.folderId = folderId;
            touchDocument(document);
          }),
        moveFolder: (folderId, parentId) =>
          updateWorkspace((state) => {
            const folder = state.folders.find((item) => item.id === folderId);
            const parentFolder = state.folders.find((item) => item.id === parentId);

            if (
              !folder ||
              folder.trashedAt ||
              !parentFolder ||
              parentFolder.trashedAt ||
              folder.id === parentId ||
              folder.parentId === parentId ||
              isDescendantFolder(state.folders, folderId, parentId)
            ) {
              return;
            }

            folder.parentId = parentId;
            folder.updatedAt = stampNow();
          }),
        renameFolder: (folderId, name) =>
          updateWorkspace((state) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || folder.trashedAt) {
              return;
            }

            folder.name = name;
            folder.updatedAt = stampNow();
          }),
        replaceWorkspace: (snapshot) =>
          set({
            activeHistoryTarget: null,
            ...normalizeWorkspaceSnapshot(snapshot),
            historyFuture: [],
            historyPast: [],
            hydrated: true,
            lastHistoryGroup: null,
            pendingHistoryCommentRestore: null,
            pendingHistorySelection: null,
          }),
        replaceDocument: (documentId, nextDocument) =>
          updateWorkspace((state) => {
            state.documents = state.documents.map((document) =>
              document.id === documentId
                ? {
                    ...nextDocument,
                    id: documentId,
                    trashedAt: document.trashedAt,
                    updatedAt: stampNow(),
                  }
                : document,
            );
            state.comments = state.comments.filter((comment) => comment.documentId !== documentId);
            state.suggestions = state.suggestions.filter(
              (suggestion) => suggestion.documentId !== documentId,
            );
          }),
        replacePoint: (documentId, sectionId, pointId, recipe) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            section.points = section.points.map((point) => (point.id === pointId ? recipe(point) : point));
            touchDocument(document);
          }),
        reorderBeats: (documentId, sectionId, pointId, activeIndex, overIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            point.beats = reorderList(point.beats, activeIndex, overIndex);
            touchDocument(document);
          }),
        moveBeat: (
          documentId,
          sourceSectionId,
          sourcePointId,
          targetSectionId,
          targetPointId,
          beatId,
          targetIndex,
        ) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const sourcePoint = document ? findPoint(document, sourceSectionId, sourcePointId) : undefined;
            const targetPoint = document ? findPoint(document, targetSectionId, targetPointId) : undefined;

            if (!document || document.trashedAt || !sourcePoint || !targetPoint) {
              return;
            }

            const sourceIndex = sourcePoint.beats.findIndex((beat) => beat.id === beatId);

            if (sourceIndex < 0) {
              return;
            }

            const [movedBeat] = sourcePoint.beats.splice(sourceIndex, 1);

            if (!movedBeat) {
              return;
            }

            const insertionIndex = Math.max(0, Math.min(targetIndex, targetPoint.beats.length));
            targetPoint.beats.splice(insertionIndex, 0, movedBeat);

            if (sourcePoint.beats.length === 0) {
              sourcePoint.beats.push(createEmptyBeat());
            }

            removeCommentsAndSuggestionsForPointVariations(state, documentId, [
              {
                pointId: sourcePointId,
                pointVariationId: sourcePoint.activeVariationId,
              },
              {
                pointId: targetPointId,
                pointVariationId: targetPoint.activeVariationId,
              },
            ]);
            touchDocument(document);
          }),
        moveBeats: (documentId, beatIds, targetPointId, targetIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const targetIds = new Set(beatIds);

            if (targetIds.size === 0) {
              return;
            }

            const movingBeats = document.sections.flatMap((section) =>
              section.points.flatMap((point) => point.beats.filter((beat) => targetIds.has(beat.id))),
            );

            if (movingBeats.length === 0) {
              return;
            }

            let targetPoint: WritingDocument["sections"][number]["points"][number] | undefined;
            const affectedPointTargets = new Map<string, { pointId: string; pointVariationId: string }>();

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                if (point.id === targetPointId) {
                  targetPoint = point;
                }

                const nextBeats = point.beats.filter((beat) => !targetIds.has(beat.id));

                if (nextBeats.length !== point.beats.length) {
                  point.beats = nextBeats;
                  affectedPointTargets.set(point.id, {
                    pointId: point.id,
                    pointVariationId: point.activeVariationId,
                  });
                }
              });
            });

            if (!targetPoint) {
              return;
            }

            const insertionIndex = Math.max(0, Math.min(targetIndex, targetPoint.beats.length));
            targetPoint.beats.splice(insertionIndex, 0, ...movingBeats);
            affectedPointTargets.set(targetPoint.id, {
              pointId: targetPoint.id,
              pointVariationId: targetPoint.activeVariationId,
            });

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                if (point.beats.length === 0) {
                  point.beats.push(createEmptyBeat());
                }
              });
            });

            removeCommentsAndSuggestionsForPointVariations(
              state,
              documentId,
              Array.from(affectedPointTargets.values()),
            );
            touchDocument(document);
          }),
        movePoint: (documentId, sourceSectionId, targetSectionId, pointId, targetIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const sourceSection = document ? findSection(document, sourceSectionId) : undefined;
            const targetSection = document ? findSection(document, targetSectionId) : undefined;

            if (!document || document.trashedAt || !sourceSection || !targetSection) {
              return;
            }

            const sourceIndex = sourceSection.points.findIndex((point) => point.id === pointId);

            if (sourceIndex < 0) {
              return;
            }

            const [movedPoint] = sourceSection.points.splice(sourceIndex, 1);

            if (!movedPoint) {
              return;
            }

            const insertionIndex = Math.max(0, Math.min(targetIndex, targetSection.points.length));
            targetSection.points.splice(insertionIndex, 0, movedPoint);

            if (sourceSection.points.length === 0) {
              sourceSection.points.push(
                createEmptyPoint({
                  color: chooseNearbySafePointColor(sourceSection.points, 0),
                }),
              );
            }

            state.comments = state.comments.map((comment) =>
              comment.documentId === documentId &&
              comment.pointId === pointId &&
              comment.sectionVariationId === sourceSection.activeVariationId
                ? {
                    ...comment,
                    sectionId: targetSectionId,
                    sectionVariationId: targetSection.activeVariationId,
                    updatedAt: stampNow(),
                  }
                : comment,
            );
            state.suggestions = state.suggestions.map((suggestion) =>
              suggestion.documentId === documentId &&
              suggestion.pointId === pointId &&
              suggestion.sectionVariationId === sourceSection.activeVariationId
                ? {
                    ...suggestion,
                    sectionId: targetSectionId,
                    sectionVariationId: targetSection.activeVariationId,
                  }
                : suggestion,
            );
            touchDocument(document);
          }),
        movePoints: (documentId, pointIds, targetSectionId, targetIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const targetIds = new Set(pointIds);

            if (targetIds.size === 0) {
              return;
            }

            const movingPoints = document.sections.flatMap((section) =>
              section.points.filter((point) => targetIds.has(point.id)),
            );

            if (movingPoints.length === 0) {
              return;
            }

            const targetSection = findSection(document, targetSectionId);

            if (!targetSection) {
              return;
            }

            const sourceSectionVariationIdsByPointId = new Map<string, string>();

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                if (targetIds.has(point.id)) {
                  sourceSectionVariationIdsByPointId.set(point.id, section.activeVariationId);
                }
              });
            });

            document.sections.forEach((section) => {
              section.points = section.points.filter((point) => !targetIds.has(point.id));
            });

            const insertionIndex = Math.max(0, Math.min(targetIndex, targetSection.points.length));
            targetSection.points.splice(insertionIndex, 0, ...movingPoints);

            document.sections.forEach((section) => {
              if (section.points.length === 0) {
                section.points.push(
                  createEmptyPoint({
                    color: chooseNearbySafePointColor(section.points, 0),
                  }),
                );
              }
            });

            state.comments = state.comments.map((comment) =>
              comment.documentId === documentId &&
              targetIds.has(comment.pointId) &&
              comment.sectionVariationId === sourceSectionVariationIdsByPointId.get(comment.pointId)
                ? {
                    ...comment,
                    sectionId: targetSectionId,
                    sectionVariationId: targetSection.activeVariationId,
                    updatedAt: stampNow(),
                  }
                : comment,
            );
            state.suggestions = state.suggestions.map((suggestion) =>
              suggestion.documentId === documentId &&
              targetIds.has(suggestion.pointId) &&
              suggestion.sectionVariationId === sourceSectionVariationIdsByPointId.get(suggestion.pointId)
                ? {
                    ...suggestion,
                    sectionId: targetSectionId,
                    sectionVariationId: targetSection.activeVariationId,
                  }
                : suggestion,
            );
            touchDocument(document);
          }),
        moveSections: (documentId, sectionIds, targetIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const targetIds = new Set(sectionIds);

            if (targetIds.size === 0) {
              return;
            }

            const movingSections = document.sections.filter((section) => targetIds.has(section.id));

            if (movingSections.length === 0) {
              return;
            }

            const remainingSections = document.sections.filter((section) => !targetIds.has(section.id));
            const insertionIndex = Math.max(0, Math.min(targetIndex, remainingSections.length));
            remainingSections.splice(insertionIndex, 0, ...movingSections);
            document.sections = remainingSections;
            touchDocument(document);
          }),
        reorderPoints: (documentId, sectionId, activeIndex, overIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            section.points = reorderList(section.points, activeIndex, overIndex);
            touchDocument(document);
          }),
        reorderSections: (documentId, activeIndex, overIndex) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            document.sections = reorderList(document.sections, activeIndex, overIndex);
            touchDocument(document);
          }),
        resetWorkspace: () =>
          set({
            activeHistoryTarget: null,
            ...createInitialWorkspace(),
            historyFuture: [],
            historyPast: [],
            hydrated: true,
            lastHistoryGroup: null,
            pendingHistoryCommentRestore: null,
            pendingHistorySelection: null,
          }),
        restoreDocument: (documentId) =>
          updateWorkspace((state) => {
            const document = state.documents.find((item) => item.id === documentId);
            const folder = document ? findNearestRestorableFolder(state.folders, document.folderId) : null;

            if (!document || !document.trashedAt || !folder) {
              return;
            }

            document.folderId = folder.id;
            document.trashedAt = undefined;
            touchDocument(document);
          }),
        restoreFolder: (folderId) =>
          updateWorkspace((state) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || !folder.parentId || !folder.trashedAt) {
              return;
            }

            const parentFolder = findNearestRestorableFolder(state.folders, folder.parentId);

            if (!parentFolder) {
              return;
            }

            const folderIdsToRestore = collectFolderTreeIds(state.folders, folderId);
            const restoredAt = stampNow();

            folder.parentId = parentFolder.id;

            for (const item of state.folders) {
              if (folderIdsToRestore.has(item.id)) {
                item.trashedAt = undefined;
                item.updatedAt = restoredAt;
              }
            }

            for (const document of state.documents) {
              if (folderIdsToRestore.has(document.folderId)) {
                document.trashedAt = undefined;
                document.updatedAt = restoredAt;
              }
            }
          }),
        redo: () => {
          let redone = false;

          set((state) => {
            if (state.historyFuture.length === 0) {
              return state;
            }

            redone = true;
            return restoreWorkspaceFromHistory(state, "redo");
          });

          return redone;
        },
        removeComment: (commentId) =>
          updateWorkspace((state) => {
            const existing = state.comments.find((item) => item.id === commentId);

            if (!existing) {
              return;
            }

            state.comments = state.comments.filter((comment) => comment.id !== commentId);
            state.suggestions = state.suggestions.filter((suggestion) => suggestion.commentId !== commentId);
          }),
        resetHistoryMerge: () =>
          set((state) => ({
            ...state,
            lastHistoryGroup: null,
          })),
        setActiveHistoryTarget: (target) =>
          set((state) => ({
            ...state,
            activeHistoryTarget: target,
          })),
        saveComment: (comment, options) => {
          const recipe = (state: WorkspaceSnapshot) => {
            const existing = state.comments.find((item) => item.id === comment.id);

            if (existing) {
              Object.assign(existing, { ...comment, updatedAt: stampNow() });
              return;
            }

            state.comments.unshift(comment);
          };

          if (options?.history === false) {
            set((state) => {
              const nextSnapshot = cloneWorkspaceSnapshot(state);
              recipe(nextSnapshot);

              return {
                ...state,
                ...normalizeWorkspaceSnapshot(nextSnapshot),
              };
            });
            return;
          }

          updateWorkspace(recipe, {
            historyCommentRestore: options?.historyCommentRestore,
            historySelections: options?.historySelections,
            historyTarget: options?.historyTarget,
          });
        },
        saveSuggestions: (commentId, suggestions) =>
          set((state) => {
            const nextSnapshot = cloneWorkspaceSnapshot(state);
            const comment = state.comments.find((item) => item.id === commentId);

            if (!comment) {
              return state;
            }

            const nextComment = nextSnapshot.comments.find((item) => item.id === commentId);

            if (nextComment) {
              nextComment.suggestionStatus = suggestions.length ? "ready" : "failed";
              nextComment.updatedAt = stampNow();
            }

            nextSnapshot.suggestions = [
              ...nextSnapshot.suggestions.filter((suggestion) => suggestion.commentId !== commentId),
              ...suggestions,
            ];
            return {
              ...state,
              ...normalizeWorkspaceSnapshot(nextSnapshot),
            };
          }),
        takePendingHistorySelection: (): WorkspaceHistorySelection | null => {
          const selection: WorkspaceHistorySelection | null = get().pendingHistorySelection;

          if (selection) {
            set((state) => ({
              ...state,
              pendingHistorySelection: null,
            }));
          }

          return selection;
        },
        takePendingHistoryCommentRestore: (): WorkspaceHistoryCommentRestore | null => {
          const restore: WorkspaceHistoryCommentRestore | null = get().pendingHistoryCommentRestore;

          if (restore) {
            set((state) => ({
              ...state,
              pendingHistoryCommentRestore: null,
            }));
          }

          return restore;
        },
        undo: () => {
          let undone = false;

          set((state) => {
            if (state.historyPast.length === 0) {
              return state;
            }

            undone = true;
            return restoreWorkspaceFromHistory(state, "undo");
          });

          return undone;
        },
        renameBeatVariation: (documentId, sectionId, pointId, beatId, variationId, name) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;
            const beat = point?.beats.find((item) => item.id === beatId);

            if (!document || document.trashedAt || !point || !beat) {
              return;
            }

            if (!renameBeatVariation(beat, variationId, name)) {
              return;
            }

            touchDocument(document);
          }),
        renamePointVariation: (documentId, sectionId, pointId, variationId, name) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            if (!renamePointVariation(point, variationId, name)) {
              return;
            }

            touchDocument(document);
          }),
        renameSectionVariation: (documentId, sectionId, variationId, name) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            if (!renameSectionVariation(section, variationId, name)) {
              return;
            }

            touchDocument(document);
          }),
        switchBeatVariation: (documentId, sectionId, pointId, beatId, variationId) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;
            const beat = point?.beats.find((item) => item.id === beatId);

            if (!document || document.trashedAt || !point || !beat) {
              return;
            }

            if (!activateBeatVariation(beat, variationId)) {
              return;
            }

            touchDocument(document);
          }),
        switchPointVariation: (documentId, sectionId, pointId, variationId) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            if (!activatePointVariation(point, variationId)) {
              return;
            }

            touchDocument(document);
          }),
        switchSectionVariation: (documentId, sectionId, variationId) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            if (!activateSectionVariation(section, variationId)) {
              return;
            }

            touchDocument(document);
          }),
        updateBeat: (documentId, sectionId, pointId, beatId, patch) => {
          const snapshot = get();
          const currentDocument = findDocument(snapshot, documentId);
          const currentPoint = currentDocument ? findPoint(currentDocument, sectionId, pointId) : undefined;
          const activeBeatVariationId =
            currentPoint?.beats.find((item) => item.id === beatId)?.activeVariationId ?? null;

          return updateWorkspace(
            (state) => {
              const document = findDocument(state, documentId);
              const point = document ? findPoint(document, sectionId, pointId) : undefined;
              const beat = point?.beats.find((item) => item.id === beatId);

              if (!document || document.trashedAt || !point || !beat) {
                return;
              }

              const previousPoint =
                Object.prototype.hasOwnProperty.call(patch, "content") &&
                hasCommentsForPoint(state, documentId, pointId, point.activeVariationId)
                  ? clonePoint(point)
                  : null;

              Object.assign(beat, patch);

              if (Object.prototype.hasOwnProperty.call(patch, "content") && beat.label) {
                beat.labelStatus = "stale";
              }

              if (previousPoint) {
                reanchorCommentsForPointChange(
                  state,
                  documentId,
                  pointId,
                  point.activeVariationId,
                  previousPoint,
                  point,
                );
              }

              touchDocument(document);
            },
            Object.prototype.hasOwnProperty.call(patch, "content")
              ? activeBeatVariationId
                ? { groupKey: `beat-content:${documentId}:${sectionId}:${pointId}:${beatId}:${activeBeatVariationId}` }
                : undefined
              : Object.prototype.hasOwnProperty.call(patch, "label")
                ? activeBeatVariationId
                  ? { groupKey: `beat-label:${documentId}:${sectionId}:${pointId}:${beatId}:${activeBeatVariationId}` }
                  : undefined
                : undefined,
          );
        },
        updateDocumentMeta: (documentId, patch, options) =>
          updateWorkspace(
            (state) => {
              const document = findDocument(state, documentId);

              if (!document || document.trashedAt) {
                return;
              }

              Object.assign(document, {
                ...patch,
                title:
                  patch.title === undefined
                    ? document.title
                    : patch.title.trim() || DEFAULT_DOCUMENT_TITLE,
              });
              touchDocument(document);
            },
            patch.thesis !== undefined && patch.title === undefined && patch.tone === undefined
              ? { groupKey: `document-thesis:${documentId}` }
              : patch.title !== undefined && patch.thesis === undefined && patch.tone === undefined
                ? { groupKey: `document-title:${documentId}` }
                : patch.tone !== undefined && patch.title === undefined && patch.thesis === undefined
                  ? {
                      groupKey: options?.historyGroupKey
                        ? `document-tone:${documentId}:${options.historyGroupKey}`
                        : `document-tone:${documentId}`,
                      historyTarget: options?.historyTarget,
                    }
                  : undefined,
          ),
        updateDocumentTitle: (documentId, title, options) =>
          updateWorkspace(
            (state) => {
              const document = findDocument(state, documentId);

              if (!document || document.trashedAt) {
                return;
              }

              document.title =
                options?.normalize === false ? title : title.trim() || DEFAULT_DOCUMENT_TITLE;
              touchDocument(document);
            },
            { groupKey: `document-title:${documentId}` },
          ),
        updatePointLabel: (documentId, sectionId, pointId, label) => {
          const currentDocument = findDocument(get(), documentId);
          const activePointVariationId =
            currentDocument ? findPoint(currentDocument, sectionId, pointId)?.activeVariationId ?? null : null;

          return updateWorkspace(
            (state) => {
              const document = findDocument(state, documentId);
              const point = document ? findPoint(document, sectionId, pointId) : undefined;

              if (!document || document.trashedAt || !point) {
                return;
              }

              point.label = label;
              point.labelStatus = "fresh";
              touchDocument(document);
            },
            activePointVariationId
              ? { groupKey: `point-label:${documentId}:${sectionId}:${pointId}:${activePointVariationId}` }
              : undefined,
          );
        },
        updatePointColor: (documentId, sectionId, pointId, color) =>
          updateWorkspace((state) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            point.color = color;
            touchDocument(document);
          }),
        updateRevisionSettings: (patch) =>
          updateWorkspace((state) => {
            state.settings = {
              ...state.settings,
              ...patch,
            };
          }),
        updateSectionTitle: (documentId, sectionId, title) => {
          const currentDocument = findDocument(get(), documentId);
          const activeSectionVariationId =
            currentDocument ? findSection(currentDocument, sectionId)?.activeVariationId ?? null : null;

          return updateWorkspace(
            (state) => {
              const document = findDocument(state, documentId);
              const section = document ? findSection(document, sectionId) : undefined;

              if (!document || document.trashedAt || !section) {
                return;
              }

              section.title = title;
              touchDocument(document);
            },
            activeSectionVariationId
              ? { groupKey: `section-title:${documentId}:${sectionId}:${activeSectionVariationId}` }
              : undefined,
          );
        },
      };
    },
    {
      name: "writing-app-workspace-v3",
      migrate: (persistedState) => {
        return parseWorkspaceSnapshot(persistedState as Partial<WorkspaceSnapshot> | undefined);
      },
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
      },
      partialize: (state) => snapshotFromState(state),
      storage: createJSONStorage(() => createDebouncedStateStorage(localStorage)),
      version: 5,
    },
  ),
);

export function useDocumentParagraph(documentId: string, sectionId: string, pointId: string) {
  return useWorkspaceStore((state) => {
    const document = state.documents.find((item) => item.id === documentId);
    const point = document?.sections
      .find((section) => section.id === sectionId)
      ?.points.find((candidate) => candidate.id === pointId);

    return point ? pointToParagraph(point) : { ranges: [], text: "" };
  });
}
