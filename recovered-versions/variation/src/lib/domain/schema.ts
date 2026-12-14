import { z } from "zod";

import {
  DOCUMENT_THESIS_MAX_LENGTH,
  STRUCTURE_LABEL_MAX_LENGTH,
} from "@/lib/domain/limits";
import { createId, slugify } from "@/lib/utils";

export const WORKSPACE_ROOT_NAME = "Workspace";
export const WORKSPACE_SNAPSHOT_VERSION = 4 as const;
export const TRASH_RETENTION_DAYS = 30 as const;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_DOCUMENT_TITLE = "Untitled draft";

export const editorModeSchema = z.enum(["outline", "draft", "polish"]);
export type EditorMode = z.infer<typeof editorModeSchema>;

export const labelStatusSchema = z.enum(["fresh", "stale"]);
export type LabelStatus = z.infer<typeof labelStatusSchema>;

export const pointColorSchema = z.enum([
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
  "gray",
]);
export type PointColor = z.infer<typeof pointColorSchema>;
export const POINT_COLOR_ORDER = pointColorSchema.options;

const variationIdSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() ? value : createId("variation")),
  z.string(),
);

export function pickPointColor(excludedColors: PointColor[] = []): PointColor {
  const available = POINT_COLOR_ORDER.filter((color) => !excludedColors.includes(color));
  const pool = available.length > 0 ? available : POINT_COLOR_ORDER;

  return pool[Math.floor(Math.random() * pool.length)];
}

export const beatVariationSchema = z.object({
  content: z.string(),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  leadingBreak: z.boolean().default(false),
  name: z.string().trim().max(80).optional(),
});
export type BeatVariation = z.infer<typeof beatVariationSchema>;

export const beatSchema = z.object({
  activeVariationId: variationIdSchema,
  content: z.string(),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  leadingBreak: z.boolean().default(false),
  variations: z.array(beatVariationSchema).default([]),
});
export type Beat = z.infer<typeof beatSchema>;

export const pointVariationSchema = z.object({
  beats: z.array(beatSchema).default([]),
  color: pointColorSchema.default("yellow"),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  name: z.string().trim().max(80).optional(),
});
export type PointVariation = z.infer<typeof pointVariationSchema>;

export const pointSchema = z.object({
  activeVariationId: variationIdSchema,
  beats: z.array(beatSchema).default([]),
  color: pointColorSchema.default("yellow"),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  variations: z.array(pointVariationSchema).default([]),
});
export type Point = z.infer<typeof pointSchema>;

export const sectionVariationSchema = z.object({
  id: z.string(),
  name: z.string().trim().max(80).optional(),
  points: z.array(pointSchema).default([]),
  title: z.string().trim().max(120),
});
export type SectionVariation = z.infer<typeof sectionVariationSchema>;

export const sectionSchema = z.object({
  activeVariationId: variationIdSchema,
  id: z.string(),
  points: z.array(pointSchema).default([]),
  title: z.string().trim().max(120),
  variations: z.array(sectionVariationSchema).default([]),
});
export type Section = z.infer<typeof sectionSchema>;

export const documentSchema = z.object({
  createdAt: z.string(),
  folderId: z.string(),
  id: z.string(),
  sections: z.array(sectionSchema).default([]),
  thesis: z.string().max(DOCUMENT_THESIS_MAX_LENGTH).default(""),
  title: z.string().trim().min(1).max(140),
  tone: z.array(z.string().trim().min(1).max(48)).default([]),
  trashedAt: z.string().optional(),
  updatedAt: z.string(),
});
export type WritingDocument = z.infer<typeof documentSchema>;

export const folderSchema = z.object({
  color: z.string().default("sage"),
  createdAt: z.string(),
  description: z.string().max(160).optional(),
  id: z.string(),
  name: z.string().trim().min(1).max(80),
  parentId: z.string().optional(),
  trashedAt: z.string().optional(),
  updatedAt: z.string(),
});
export type Folder = z.infer<typeof folderSchema>;

export const commentAnchorSchema = z.object({
  beatIds: z.array(z.string()).default([]),
  beatVariationIds: z.array(z.string()).default([]),
  end: z.number().int().min(0),
  scope: z.enum(["fragment", "sentence"]).default("fragment"),
  selectedText: z.string().default(""),
  sentenceEnd: z.number().int().min(0).default(0),
  sentenceStart: z.number().int().min(0).default(0),
  sentenceText: z.string().default(""),
  start: z.number().int().min(0),
});
export type CommentAnchor = z.infer<typeof commentAnchorSchema>;

export const commentThreadSchema = z.object({
  anchor: commentAnchorSchema,
  createdAt: z.string(),
  diagnosis: z.string().max(240).default(""),
  documentId: z.string(),
  id: z.string(),
  instruction: z.string().trim().min(1).max(320),
  optionCount: z.number().int().min(3).max(5).default(3),
  origin: z.enum(["ai", "user"]).default("user"),
  pointId: z.string(),
  pointVariationId: z.string().optional(),
  sectionId: z.string(),
  sectionVariationId: z.string().optional(),
  status: z.enum(["accepted", "open", "resolved"]).default("open"),
  suggestionStatus: z.enum(["failed", "idle", "pending", "ready"]).default("idle"),
  updatedAt: z.string(),
});
export type CommentThread = z.infer<typeof commentThreadSchema>;

export const suggestionSchema = z.object({
  commentId: z.string(),
  content: z.string().min(1),
  createdAt: z.string(),
  documentId: z.string(),
  id: z.string(),
  index: z.number().int().min(0),
  label: z.string().trim().min(1).max(80).optional(),
  pointId: z.string(),
  pointVariationId: z.string().optional(),
  rationale: z.string().trim().min(1).max(240).optional(),
  sectionId: z.string(),
  sectionVariationId: z.string().optional(),
  status: z.enum(["accepted", "ready", "rejected"]).default("ready"),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export const revisionSettingsSchema = z.object({
  autoGenerateSuggestions: z.boolean().default(true),
  optionsPerComment: z.number().int().min(3).max(5).default(3),
  preferredModel: z.string().default("google/gemini-2.5-flash-lite"),
});
export type RevisionSettings = z.infer<typeof revisionSettingsSchema>;

export const workspaceSnapshotSchema = z.object({
  comments: z.array(commentThreadSchema).default([]),
  documents: z.array(documentSchema).default([]),
  folders: z.array(folderSchema).default([]),
  settings: revisionSettingsSchema.default({
    autoGenerateSuggestions: true,
    optionsPerComment: 3,
    preferredModel: "google/gemini-2.5-flash-lite",
  }),
  suggestions: z.array(suggestionSchema).default([]),
  version: z.literal(WORKSPACE_SNAPSHOT_VERSION).default(WORKSPACE_SNAPSHOT_VERSION),
});
export type WorkspaceSnapshot = z.infer<typeof workspaceSnapshotSchema>;

export function stampNow() {
  return new Date().toISOString();
}

export function cloneBeat(beat: Beat): Beat {
  return beatSchema.parse({
    ...beat,
    variations: beat.variations.map((variation) => ({ ...variation })),
  });
}

export function clonePoint(point: Point): Point {
  return pointSchema.parse({
    ...point,
    beats: point.beats.map(cloneBeat),
    variations: point.variations.map((variation) => ({
      ...variation,
      beats: variation.beats.map(cloneBeat),
    })),
  });
}

export function cloneSection(section: Section): Section {
  return sectionSchema.parse({
    ...section,
    points: section.points.map(clonePoint),
    variations: section.variations.map((variation) => ({
      ...variation,
      points: variation.points.map(clonePoint),
    })),
  });
}

function createBeatVariationFromBeat(
  beat: Pick<Beat, "activeVariationId" | "content" | "label" | "labelStatus" | "leadingBreak">,
  options?: { id?: string; name?: string },
): BeatVariation {
  return beatVariationSchema.parse({
    content: beat.content,
    id: options?.id ?? beat.activeVariationId,
    label: beat.label,
    labelStatus: beat.labelStatus,
    leadingBreak: beat.leadingBreak,
    name: options?.name,
  });
}

function createPointVariationFromPoint(
  point: Pick<Point, "activeVariationId" | "beats" | "color" | "label" | "labelStatus">,
  options?: { id?: string; name?: string },
): PointVariation {
  return pointVariationSchema.parse({
    beats: point.beats.map(cloneBeat),
    color: point.color,
    id: options?.id ?? point.activeVariationId,
    label: point.label,
    labelStatus: point.labelStatus,
    name: options?.name,
  });
}

function createSectionVariationFromSection(
  section: Pick<Section, "activeVariationId" | "points" | "title">,
  options?: { id?: string; name?: string },
): SectionVariation {
  return sectionVariationSchema.parse({
    id: options?.id ?? section.activeVariationId,
    name: options?.name,
    points: section.points.map(clonePoint),
    title: section.title,
  });
}

export function synchronizeBeatVariations(beat: Beat) {
  const activeIndex = beat.variations.findIndex((variation) => variation.id === beat.activeVariationId);
  const nextActive = createBeatVariationFromBeat(beat, {
    id: beat.activeVariationId,
    name: activeIndex >= 0 ? beat.variations[activeIndex]?.name : undefined,
  });

  if (activeIndex >= 0) {
    beat.variations[activeIndex] = nextActive;
    return beat;
  }

  beat.variations.push(nextActive);
  return beat;
}

export function synchronizePointVariations(point: Point) {
  point.beats.forEach(synchronizeBeatVariations);
  const activeIndex = point.variations.findIndex((variation) => variation.id === point.activeVariationId);
  const nextActive = createPointVariationFromPoint(point, {
    id: point.activeVariationId,
    name: activeIndex >= 0 ? point.variations[activeIndex]?.name : undefined,
  });

  if (activeIndex >= 0) {
    point.variations[activeIndex] = nextActive;
    return point;
  }

  point.variations.push(nextActive);
  return point;
}

export function synchronizeSectionVariations(section: Section) {
  section.points.forEach(synchronizePointVariations);
  const activeIndex = section.variations.findIndex((variation) => variation.id === section.activeVariationId);
  const nextActive = createSectionVariationFromSection(section, {
    id: section.activeVariationId,
    name: activeIndex >= 0 ? section.variations[activeIndex]?.name : undefined,
  });

  if (activeIndex >= 0) {
    section.variations[activeIndex] = nextActive;
    return section;
  }

  section.variations.push(nextActive);
  return section;
}

export function synchronizeDocumentVariations(document: WritingDocument) {
  document.sections.forEach(synchronizeSectionVariations);
  return document;
}

function applyBeatVariation(beat: Beat, variation: BeatVariation) {
  beat.activeVariationId = variation.id;
  beat.content = variation.content;
  beat.label = variation.label;
  beat.labelStatus = variation.labelStatus;
  beat.leadingBreak = variation.leadingBreak;
}

function applyPointVariation(point: Point, variation: PointVariation) {
  point.activeVariationId = variation.id;
  point.beats = variation.beats.map(cloneBeat);
  point.color = variation.color;
  point.label = variation.label;
  point.labelStatus = variation.labelStatus;
}

function applySectionVariation(section: Section, variation: SectionVariation) {
  section.activeVariationId = variation.id;
  section.points = variation.points.map(clonePoint);
  section.title = variation.title;
}

export function activateBeatVariation(beat: Beat, variationId: string) {
  synchronizeBeatVariations(beat);
  const target = beat.variations.find((variation) => variation.id === variationId);

  if (!target) {
    return false;
  }

  applyBeatVariation(beat, target);
  return true;
}

export function activatePointVariation(point: Point, variationId: string) {
  synchronizePointVariations(point);
  const target = point.variations.find((variation) => variation.id === variationId);

  if (!target) {
    return false;
  }

  applyPointVariation(point, target);
  return true;
}

export function activateSectionVariation(section: Section, variationId: string) {
  synchronizeSectionVariations(section);
  const target = section.variations.find((variation) => variation.id === variationId);

  if (!target) {
    return false;
  }

  applySectionVariation(section, target);
  return true;
}

export function createBeatVariation(beat: Beat, name?: string) {
  synchronizeBeatVariations(beat);
  const nextVariation = createBeatVariationFromBeat(beat, {
    id: createId("variation"),
    name,
  });

  beat.variations.push(nextVariation);
  applyBeatVariation(beat, nextVariation);
  return nextVariation.id;
}

export function createPointVariation(point: Point, name?: string) {
  synchronizePointVariations(point);
  const nextVariation = createPointVariationFromPoint(point, {
    id: createId("variation"),
    name,
  });

  point.variations.push(nextVariation);
  applyPointVariation(point, nextVariation);
  return nextVariation.id;
}

export function createSectionVariation(section: Section, name?: string) {
  synchronizeSectionVariations(section);
  const nextVariation = createSectionVariationFromSection(section, {
    id: createId("variation"),
    name,
  });

  section.variations.push(nextVariation);
  applySectionVariation(section, nextVariation);
  return nextVariation.id;
}

export function renameBeatVariation(beat: Beat, variationId: string, name: string) {
  synchronizeBeatVariations(beat);
  const variation = beat.variations.find((candidate) => candidate.id === variationId);

  if (!variation) {
    return false;
  }

  variation.name = name.trim() || undefined;
  return true;
}

export function renamePointVariation(point: Point, variationId: string, name: string) {
  synchronizePointVariations(point);
  const variation = point.variations.find((candidate) => candidate.id === variationId);

  if (!variation) {
    return false;
  }

  variation.name = name.trim() || undefined;
  return true;
}

export function renameSectionVariation(section: Section, variationId: string, name: string) {
  synchronizeSectionVariations(section);
  const variation = section.variations.find((candidate) => candidate.id === variationId);

  if (!variation) {
    return false;
  }

  variation.name = name.trim() || undefined;
  return true;
}

export function getBeatVariationName(beat: Beat, variationId: string) {
  return beat.variations.find((variation) => variation.id === variationId)?.name;
}

export function getPointVariationName(point: Point, variationId: string) {
  return point.variations.find((variation) => variation.id === variationId)?.name;
}

export function getSectionVariationName(section: Section, variationId: string) {
  return section.variations.find((variation) => variation.id === variationId)?.name;
}

export function createEmptyBeat(partial?: Partial<Beat>): Beat {
  const beat = beatSchema.parse({
    activeVariationId: partial?.activeVariationId ?? createId("variation"),
    content: "",
    id: createId("beat"),
    labelStatus: "fresh",
    leadingBreak: false,
    variations: [],
    ...partial,
  });

  return synchronizeBeatVariations(beat);
}

export function createEmptyPoint(partial?: Partial<Point>): Point {
  const point = pointSchema.parse({
    activeVariationId: partial?.activeVariationId ?? createId("variation"),
    beats: [createEmptyBeat()],
    color: pickPointColor(),
    id: createId("point"),
    labelStatus: "fresh",
    variations: [],
    ...partial,
  });

  return synchronizePointVariations(point);
}

export function createEmptySection(partial?: Partial<Section>): Section {
  const section = sectionSchema.parse({
    activeVariationId: partial?.activeVariationId ?? createId("variation"),
    id: createId("section"),
    points: [createEmptyPoint()],
    title: "",
    variations: [],
    ...partial,
  });

  return synchronizeSectionVariations(section);
}

export function createFolder(
  name: string,
  color = "sage",
  options?: { description?: string; parentId?: string },
): Folder {
  const timestamp = stampNow();

  return folderSchema.parse({
    color,
    createdAt: timestamp,
    description: options?.description,
    id: createId("folder"),
    name,
    parentId: options?.parentId,
    updatedAt: timestamp,
  });
}

export function createDocument(
  folderId: string,
  partial?: Partial<WritingDocument>,
): WritingDocument {
  const timestamp = stampNow();
  const title = partial?.title?.trim() || DEFAULT_DOCUMENT_TITLE;

  return documentSchema.parse({
    createdAt: timestamp,
    folderId,
    id: createId("document"),
    sections: [createEmptySection()],
    thesis: "",
    title,
    tone: ["Precise", "Reflective", "Calm"],
    updatedAt: timestamp,
    ...partial,
  });
}

function isExpiredTrashTimestamp(timestamp: string | undefined) {
  if (!timestamp) {
    return false;
  }

  const parsed = new Date(timestamp).getTime();

  if (Number.isNaN(parsed)) {
    return false;
  }

  return parsed + TRASH_RETENTION_MS <= Date.now();
}

function collectRemovedFolderIds(folders: Folder[]) {
  const folderIdsToDrop = new Set<string>();
  const queue = folders
    .filter((folder) => isExpiredTrashTimestamp(folder.trashedAt))
    .map((folder) => folder.id);

  while (queue.length > 0) {
    const folderId = queue.shift();

    if (!folderId || folderIdsToDrop.has(folderId)) {
      continue;
    }

    folderIdsToDrop.add(folderId);

    for (const folder of folders) {
      if (folder.parentId === folderId) {
        queue.push(folder.id);
      }
    }
  }

  return folderIdsToDrop;
}

export function createDocumentSlug(document: Pick<WritingDocument, "title">) {
  return slugify(document.title) || "untitled-draft";
}

function normalizeBeatRecord(beat: Partial<Beat>): Beat {
  const parsed = beatSchema.parse({
    ...beat,
    variations:
      beat.variations?.map((variation) =>
        beatVariationSchema.parse({
          ...variation,
        }),
      ) ?? [],
  });

  return synchronizeBeatVariations(parsed);
}

function normalizePointRecord(point: Partial<Point>): Point {
  const parsed = pointSchema.parse({
    ...point,
    beats: point.beats?.map(normalizeBeatRecord) ?? [],
    variations:
      point.variations?.map((variation) =>
        pointVariationSchema.parse({
          ...variation,
          beats: variation.beats?.map(normalizeBeatRecord) ?? [],
        }),
      ) ?? [],
  });

  return synchronizePointVariations(parsed);
}

function normalizeSectionRecord(section: Partial<Section>): Section {
  const parsed = sectionSchema.parse({
    ...section,
    points: section.points?.map(normalizePointRecord) ?? [],
    title: section.title?.trim() ?? "",
    variations:
      section.variations?.map((variation) =>
        sectionVariationSchema.parse({
          ...variation,
          points: variation.points?.map(normalizePointRecord) ?? [],
          title: variation.title?.trim() ?? "",
        }),
      ) ?? [],
  });

  return synchronizeSectionVariations(parsed);
}

function normalizeDocumentRecord(
  document: Partial<WritingDocument>,
  rootFolderId: string,
  validFolderIds: Set<string>,
): Record<string, unknown> {
  return {
    ...document,
    folderId: validFolderIds.has(document.folderId ?? "") ? document.folderId : rootFolderId,
    sections: document.sections?.map((section) => normalizeSectionRecord(section)) ?? [],
    title: document.title?.trim() || DEFAULT_DOCUMENT_TITLE,
    tone:
      document.tone?.map((item) => item.trim()).filter(Boolean) ??
      [],
  };
}

export function normalizeWorkspaceSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  const folders = snapshot.folders.map((folder) => folderSchema.parse(folder));
  const folderIdsToDrop = collectRemovedFolderIds(folders);
  const filteredFolders = folders.filter((folder) => !folderIdsToDrop.has(folder.id));
  const unexpiredDocuments = snapshot.documents
    .map((document) => documentSchema.parse(document))
    .filter((document) => !isExpiredTrashTimestamp(document.trashedAt) && !folderIdsToDrop.has(document.folderId));
  let rootFolder =
    filteredFolders.find((folder) => !folder.parentId && folder.name === WORKSPACE_ROOT_NAME) ??
    filteredFolders.find((folder) => !folder.parentId);

  if (!rootFolder) {
    rootFolder = createFolder(WORKSPACE_ROOT_NAME);
    filteredFolders.unshift(rootFolder);
  }

  const normalizedFolders = filteredFolders.map((folder) => {
    if (folder.id === rootFolder.id) {
      return {
        ...folder,
        parentId: undefined,
        trashedAt: undefined,
      };
    }

    if (!folder.parentId) {
      return {
        ...folder,
        parentId: rootFolder.id,
      };
    }

    return folder;
  });

  const folderIds = new Set(normalizedFolders.map((folder) => folder.id));
  const normalizedDocuments = unexpiredDocuments
    .map((document) => documentSchema.parse(normalizeDocumentRecord(document, rootFolder.id, folderIds)))
    .map((document) => synchronizeDocumentVariations(document));
  const documentIds = new Set(normalizedDocuments.map((document) => document.id));
  const pointVariationMap = new Map<string, string>();
  const sectionVariationMap = new Map<string, string>();
  const beatVariationMap = new Map<string, string>();

  normalizedDocuments.forEach((document) => {
    document.sections.forEach((section) => {
      sectionVariationMap.set(`${document.id}:${section.id}`, section.activeVariationId);
      section.points.forEach((point) => {
        pointVariationMap.set(`${document.id}:${section.id}:${point.id}`, point.activeVariationId);
        point.beats.forEach((beat) => {
          beatVariationMap.set(`${document.id}:${section.id}:${point.id}:${beat.id}`, beat.activeVariationId);
        });
      });
    });
  });

  const normalizedComments = snapshot.comments
    .map((comment) => commentThreadSchema.parse(comment))
    .filter((comment) => documentIds.has(comment.documentId))
    .map((comment) => {
      const sectionVariationId =
        comment.sectionVariationId ??
        sectionVariationMap.get(`${comment.documentId}:${comment.sectionId}`);
      const pointVariationId =
        comment.pointVariationId ??
        pointVariationMap.get(`${comment.documentId}:${comment.sectionId}:${comment.pointId}`);
      const beatVariationIds =
        comment.anchor.beatVariationIds.length > 0
          ? comment.anchor.beatVariationIds
          : comment.anchor.beatIds
              .map((beatId) =>
                beatVariationMap.get(`${comment.documentId}:${comment.sectionId}:${comment.pointId}:${beatId}`),
              )
              .filter((value): value is string => Boolean(value));

      return commentThreadSchema.parse({
        ...comment,
        anchor: {
          ...comment.anchor,
          beatVariationIds,
        },
        pointVariationId,
        sectionVariationId,
      });
    });
  const commentIds = new Set(normalizedComments.map((comment) => comment.id));

  return workspaceSnapshotSchema.parse({
    ...snapshot,
    comments: normalizedComments,
    documents: normalizedDocuments,
    folders: normalizedFolders,
    suggestions: snapshot.suggestions
      .map((suggestion) => suggestionSchema.parse(suggestion))
      .filter((suggestion) => documentIds.has(suggestion.documentId) && commentIds.has(suggestion.commentId))
      .map((suggestion) =>
        suggestionSchema.parse({
          ...suggestion,
          pointVariationId:
            suggestion.pointVariationId ??
            pointVariationMap.get(`${suggestion.documentId}:${suggestion.sectionId}:${suggestion.pointId}`),
          sectionVariationId:
            suggestion.sectionVariationId ??
            sectionVariationMap.get(`${suggestion.documentId}:${suggestion.sectionId}`),
        }),
      ),
    version: WORKSPACE_SNAPSHOT_VERSION,
  });
}
