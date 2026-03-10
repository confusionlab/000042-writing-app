"use client";

import { produce } from "immer";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { pointToParagraph, replaceParagraphRange, reorderList } from "@/lib/domain/editor";
import {
  DEFAULT_DOCUMENT_TITLE,
  type CommentThread,
  type Folder,
  type PointColor,
  pickPointColor,
  type RevisionSettings,
  type Suggestion,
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

type DocumentMetaPatch = Partial<Pick<WritingDocument, "thesis" | "title" | "tone">>;

function createInitialWorkspace(): WorkspaceSnapshot {
  return normalizeWorkspaceSnapshot(
    workspaceSnapshotSchema.parse({
      comments: [],
      documents: [],
      folders: [createFolderRecord("Workspace", "sage")],
      settings: {
        autoGenerateSuggestions: true,
        optionsPerComment: 4,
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
      optionsPerComment: 4,
      preferredModel: "google/gemini-2.5-flash-lite",
    },
    suggestions: value?.suggestions ?? [],
    version: WORKSPACE_SNAPSHOT_VERSION,
  } as WorkspaceSnapshot);
}

function touchDocument(document: WritingDocument) {
  document.updatedAt = stampNow();
}

function findDocument(state: WorkspaceStore, documentId: string) {
  return state.documents.find((document) => document.id === documentId);
}

function findSection(document: WritingDocument, sectionId: string) {
  return document.sections.find((section) => section.id === sectionId);
}

function findPoint(document: WritingDocument, sectionId: string, pointId: string) {
  return findSection(document, sectionId)?.points.find((point) => point.id === pointId);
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

function removeCommentsAndSuggestionsForPointIds(
  state: WorkspaceStore,
  documentId: string,
  pointIds: Set<string>,
) {
  state.comments = state.comments.filter(
    (comment) => comment.documentId !== documentId || !pointIds.has(comment.pointId),
  );
  state.suggestions = state.suggestions.filter(
    (suggestion) => suggestion.documentId !== documentId || !pointIds.has(suggestion.pointId),
  );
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

type WorkspaceStore = WorkspaceSnapshot & {
  acceptSuggestion: (suggestionId: string) => void;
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
  markHydrated: () => void;
  moveDocument: (documentId: string, folderId: string) => void;
  moveFolder: (folderId: string, parentId: string) => void;
  renameFolder: (folderId: string, name: string) => void;
  replaceWorkspace: (snapshot: WorkspaceSnapshot) => void;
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
  saveComment: (comment: CommentThread) => void;
  saveSuggestions: (commentId: string, suggestions: Suggestion[]) => void;
  updateBeat: (
    documentId: string,
    sectionId: string,
    pointId: string,
    beatId: string,
    patch: Partial<WritingDocument["sections"][number]["points"][number]["beats"][number]>,
  ) => void;
  updateDocumentMeta: (documentId: string, patch: DocumentMetaPatch) => void;
  updatePointLabel: (documentId: string, sectionId: string, pointId: string, label: string) => void;
  updatePointColor: (documentId: string, sectionId: string, pointId: string, color: PointColor) => void;
  updateRevisionSettings: (patch: Partial<RevisionSettings>) => void;
  updateSectionTitle: (documentId: string, sectionId: string, title: string) => void;
};

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set) => ({
      ...createInitialWorkspace(),
      acceptSuggestion: (suggestionId) =>
        set(
          produce((state: WorkspaceStore) => {
            const suggestion = state.suggestions.find((item) => item.id === suggestionId);

            if (!suggestion) {
              return;
            }

            const comment = state.comments.find((item) => item.id === suggestion.commentId);
            const document = findDocument(state, suggestion.documentId);

            if (!comment || !document) {
              return;
            }

            const point = findPoint(document, suggestion.sectionId, suggestion.pointId);

            if (!point) {
              return;
            }

            const nextPoint = replaceParagraphRange(
              point,
              comment.anchor.start,
              comment.anchor.end,
              suggestion.content,
            );
            const section = findSection(document, suggestion.sectionId);

            if (!section) {
              return;
            }

            section.points = section.points.map((item) => (item.id === point.id ? nextPoint : item));
            touchDocument(document);
            comment.status = "accepted";
            comment.updatedAt = stampNow();
            state.suggestions = state.suggestions.map((item) =>
              item.commentId === suggestion.commentId
                ? {
                    ...item,
                    status: item.id === suggestion.id ? "accepted" : "rejected",
                  }
                : item,
            );
          }),
        ),
      addBeat: (documentId, sectionId, pointId) => {
        let nextBeatId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            const nextBeat = createEmptyBeat();
            point.beats.push(nextBeat);
            nextBeatId = nextBeat.id;
            touchDocument(document);
          }),
        );

        return nextBeatId;
      },
      insertBeatAfter: (documentId, sectionId, pointId, beatId) => {
        let nextBeatId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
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
          }),
        );

        return nextBeatId;
      },
      insertPointAfter: (documentId, sectionId, pointId) => {
        let nextPointId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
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
          }),
        );

        return nextPointId;
      },
      removePoint: (documentId, sectionId, pointId) => {
        let removed = false;

        set(
          produce((state: WorkspaceStore) => {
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
            removeCommentsAndSuggestionsForPointIds(state, documentId, new Set([pointId]));
            removed = true;
            touchDocument(document);
          }),
        );

        return removed;
      },
      removePoints: (documentId, pointIds) => {
        const targetIds = new Set(pointIds);
        let removed = false;

        if (targetIds.size === 0) {
          return removed;
        }

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            document.sections.forEach((section) => {
              const nextPoints = section.points.filter((point) => !targetIds.has(point.id));

              if (nextPoints.length === section.points.length) {
                return;
              }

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

            removeCommentsAndSuggestionsForPointIds(state, documentId, targetIds);
            touchDocument(document);
          }),
        );

        return removed;
      },
      removeSection: (documentId, sectionId) => {
        let removed = false;

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            const removedPointIds = new Set(section.points.map((point) => point.id));
            const nextSections = document.sections.filter((item) => item.id !== sectionId);

            if (nextSections.length === document.sections.length) {
              return;
            }

            document.sections = nextSections;
            removeCommentsAndSuggestionsForPointIds(state, documentId, removedPointIds);
            removed = true;
            touchDocument(document);
          }),
        );

        return removed;
      },
      removeSections: (documentId, sectionIds) => {
        const targetIds = new Set(sectionIds);
        let removed = false;

        if (targetIds.size === 0) {
          return removed;
        }

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const removedPointIds = new Set(
              document.sections
                .filter((section) => targetIds.has(section.id))
                .flatMap((section) => section.points.map((point) => point.id)),
            );
            const nextSections = document.sections.filter((section) => !targetIds.has(section.id));

            if (nextSections.length === document.sections.length) {
              return;
            }

            document.sections = nextSections;
            removeCommentsAndSuggestionsForPointIds(state, documentId, removedPointIds);
            removed = true;
            touchDocument(document);
          }),
        );

        return removed;
      },
      removeBeat: (documentId, sectionId, pointId, beatId) => {
        let removed = false;

        set(
          produce((state: WorkspaceStore) => {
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
            removeCommentsAndSuggestionsForPointIds(state, documentId, new Set([pointId]));
            removed = true;
            touchDocument(document);
          }),
        );

        return removed;
      },
      removeBeats: (documentId, beatIds) => {
        const targetIds = new Set(beatIds);
        let removed = false;

        if (targetIds.size === 0) {
          return removed;
        }

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const affectedPointIds = new Set<string>();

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

                affectedPointIds.add(point.id);
                removed = true;
              });
            });

            if (!removed) {
              return;
            }

            removeCommentsAndSuggestionsForPointIds(state, documentId, affectedPointIds);
            touchDocument(document);
          }),
        );

        return removed;
      },
      addPoint: (documentId, sectionId) => {
        let nextPointId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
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
          }),
        );

        return nextPointId;
      },
      addSection: (documentId) => {
        let nextSectionId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            const nextSection = createEmptySection();
            document.sections.push(nextSection);
            nextSectionId = nextSection.id;
            touchDocument(document);
          }),
        );

        return nextSectionId;
      },
      insertSectionAfter: (documentId, sectionId) => {
        let nextSectionId: string | null = null;

        set(
          produce((state: WorkspaceStore) => {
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
          }),
        );

        return nextSectionId;
      },
      createDocument: (folderId, preset) => {
        const document = createDocument(folderId, preset);

        set(
          produce((state: WorkspaceStore) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || folder.trashedAt) {
              return;
            }

            state.documents.unshift(document);
          }),
        );

        return document.id;
      },
      createFolder: (name, options) => {
        const folder = createFolderRecord(name, "sage", options) satisfies Folder;

        set(
          produce((state: WorkspaceStore) => {
            const parentFolder = options?.parentId
              ? state.folders.find((item) => item.id === options.parentId)
              : undefined;

            if (options?.parentId && (!parentFolder || parentFolder.trashedAt)) {
              return;
            }

            state.folders.unshift(folder);
          }),
        );

        return folder.id;
      },
      deleteDocument: (documentId) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = state.documents.find((item) => item.id === documentId);

            if (!document || document.trashedAt) {
              return;
            }

            document.trashedAt = stampNow();
            touchDocument(document);
          }),
        ),
      deleteFolder: (folderId) =>
        set(
          produce((state: WorkspaceStore) => {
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
        ),
      hydrated: false,
      markHydrated: () => set({ hydrated: true }),
      moveDocument: (documentId, folderId) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const targetFolder = state.folders.find((item) => item.id === folderId);

            if (!document || document.trashedAt || !targetFolder || targetFolder.trashedAt || document.folderId === folderId) {
              return;
            }

            document.folderId = folderId;
            touchDocument(document);
          }),
        ),
      moveFolder: (folderId, parentId) =>
        set(
          produce((state: WorkspaceStore) => {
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
        ),
      replaceWorkspace: (snapshot) =>
        set({
          ...normalizeWorkspaceSnapshot(snapshot),
          hydrated: true,
        }),
      renameFolder: (folderId, name) =>
        set(
          produce((state: WorkspaceStore) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || folder.trashedAt) {
              return;
            }

            folder.name = name;
            folder.updatedAt = stampNow();
          }),
        ),
      replaceDocument: (documentId, nextDocument) =>
        set(
          produce((state: WorkspaceStore) => {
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
        ),
      replacePoint: (documentId, sectionId, pointId, recipe) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            section.points = section.points.map((point) => (point.id === pointId ? recipe(point) : point));
            touchDocument(document);
          }),
        ),
      reorderBeats: (documentId, sectionId, pointId, activeIndex, overIndex) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            point.beats = reorderList(point.beats, activeIndex, overIndex);
            touchDocument(document);
          }),
        ),
      moveBeat: (
        documentId,
        sourceSectionId,
        sourcePointId,
        targetSectionId,
        targetPointId,
        beatId,
        targetIndex,
      ) =>
        set(
          produce((state: WorkspaceStore) => {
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

            removeCommentsAndSuggestionsForPointIds(
              state,
              documentId,
              new Set([sourcePointId, targetPointId]),
            );
            touchDocument(document);
          }),
        ),
      moveBeats: (documentId, beatIds, targetPointId, targetIndex) =>
        set(
          produce((state: WorkspaceStore) => {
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
            const affectedPointIds = new Set<string>();

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                if (point.id === targetPointId) {
                  targetPoint = point;
                }

                const nextBeats = point.beats.filter((beat) => !targetIds.has(beat.id));

                if (nextBeats.length !== point.beats.length) {
                  point.beats = nextBeats;
                  affectedPointIds.add(point.id);
                }
              });
            });

            if (!targetPoint) {
              return;
            }

            const insertionIndex = Math.max(0, Math.min(targetIndex, targetPoint.beats.length));
            targetPoint.beats.splice(insertionIndex, 0, ...movingBeats);
            affectedPointIds.add(targetPoint.id);

            document.sections.forEach((section) => {
              section.points.forEach((point) => {
                if (point.beats.length === 0) {
                  point.beats.push(createEmptyBeat());
                }
              });
            });

            removeCommentsAndSuggestionsForPointIds(state, documentId, affectedPointIds);
            touchDocument(document);
          }),
        ),
      movePoint: (documentId, sourceSectionId, targetSectionId, pointId, targetIndex) =>
        set(
          produce((state: WorkspaceStore) => {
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
              comment.documentId === documentId && comment.pointId === pointId
                ? { ...comment, sectionId: targetSectionId, updatedAt: stampNow() }
                : comment,
            );
            state.suggestions = state.suggestions.map((suggestion) =>
              suggestion.documentId === documentId && suggestion.pointId === pointId
                ? { ...suggestion, sectionId: targetSectionId }
                : suggestion,
            );
            touchDocument(document);
          }),
        ),
      movePoints: (documentId, pointIds, targetSectionId, targetIndex) =>
        set(
          produce((state: WorkspaceStore) => {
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
              comment.documentId === documentId && targetIds.has(comment.pointId)
                ? { ...comment, sectionId: targetSectionId, updatedAt: stampNow() }
                : comment,
            );
            state.suggestions = state.suggestions.map((suggestion) =>
              suggestion.documentId === documentId && targetIds.has(suggestion.pointId)
                ? { ...suggestion, sectionId: targetSectionId }
                : suggestion,
            );
            touchDocument(document);
          }),
        ),
      moveSections: (documentId, sectionIds, targetIndex) =>
        set(
          produce((state: WorkspaceStore) => {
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
        ),
      reorderPoints: (documentId, sectionId, activeIndex, overIndex) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            section.points = reorderList(section.points, activeIndex, overIndex);
            touchDocument(document);
          }),
        ),
      reorderSections: (documentId, activeIndex, overIndex) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);

            if (!document || document.trashedAt) {
              return;
            }

            document.sections = reorderList(document.sections, activeIndex, overIndex);
            touchDocument(document);
          }),
        ),
      resetWorkspace: () => set({ ...createInitialWorkspace(), hydrated: true }),
      restoreDocument: (documentId) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = state.documents.find((item) => item.id === documentId);
            const folder = document ? state.folders.find((item) => item.id === document.folderId) : undefined;

            if (!document || !document.trashedAt || !folder || folder.trashedAt) {
              return;
            }

            document.trashedAt = undefined;
            touchDocument(document);
          }),
        ),
      restoreFolder: (folderId) =>
        set(
          produce((state: WorkspaceStore) => {
            const folder = state.folders.find((item) => item.id === folderId);

            if (!folder || !folder.parentId || !folder.trashedAt) {
              return;
            }

            const parentFolder = state.folders.find((item) => item.id === folder.parentId);

            if (!parentFolder || parentFolder.trashedAt) {
              return;
            }

            const folderIdsToRestore = collectFolderTreeIds(state.folders, folderId);
            const restoredAt = stampNow();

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
        ),
      saveComment: (comment) =>
        set(
          produce((state: WorkspaceStore) => {
            const existing = state.comments.find((item) => item.id === comment.id);

            if (existing) {
              Object.assign(existing, { ...comment, updatedAt: stampNow() });
              return;
            }

            state.comments.unshift(comment);
          }),
        ),
      saveSuggestions: (commentId, suggestions) =>
        set(
          produce((state: WorkspaceStore) => {
            const comment = state.comments.find((item) => item.id === commentId);

            if (comment) {
              comment.suggestionStatus = suggestions.length ? "ready" : "failed";
              comment.updatedAt = stampNow();
            }

            state.suggestions = [
              ...state.suggestions.filter((suggestion) => suggestion.commentId !== commentId),
              ...suggestions,
            ];
          }),
        ),
      updateBeat: (documentId, sectionId, pointId, beatId, patch) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;
            const beat = point?.beats.find((item) => item.id === beatId);

            if (!document || document.trashedAt || !point || !beat) {
              return;
            }

            Object.assign(beat, patch);

            if (Object.prototype.hasOwnProperty.call(patch, "content") && beat.label) {
              beat.labelStatus = "stale";
            }

            touchDocument(document);
          }),
        ),
      updateDocumentMeta: (documentId, patch) =>
        set(
          produce((state: WorkspaceStore) => {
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
          }),
        ),
      updatePointLabel: (documentId, sectionId, pointId, label) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            point.label = label;
            point.labelStatus = "fresh";
            touchDocument(document);
          }),
        ),
      updatePointColor: (documentId, sectionId, pointId, color) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const point = document ? findPoint(document, sectionId, pointId) : undefined;

            if (!document || document.trashedAt || !point) {
              return;
            }

            point.color = color;
            touchDocument(document);
          }),
        ),
      updateRevisionSettings: (patch) =>
        set(
          produce((state: WorkspaceStore) => {
            state.settings = {
              ...state.settings,
              ...patch,
            };
          }),
        ),
      updateSectionTitle: (documentId, sectionId, title) =>
        set(
          produce((state: WorkspaceStore) => {
            const document = findDocument(state, documentId);
            const section = document ? findSection(document, sectionId) : undefined;

            if (!document || document.trashedAt || !section) {
              return;
            }

            section.title = title;
            touchDocument(document);
          }),
        ),
    }),
    {
      name: "writing-app-workspace-v3",
      migrate: (persistedState) => {
        const state = persistedState as Partial<WorkspaceStore> | undefined;
        return {
          ...state,
          ...parseWorkspaceSnapshot(state),
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
      },
      storage: createJSONStorage(() => localStorage),
      version: 4,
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
