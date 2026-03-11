import { z } from "zod";

import {
  DOCUMENT_THESIS_MAX_LENGTH,
  STRUCTURE_LABEL_MAX_LENGTH,
} from "@/lib/domain/limits";
import { createId, slugify } from "@/lib/utils";

export const WORKSPACE_ROOT_NAME = "Workspace";
export const WORKSPACE_SNAPSHOT_VERSION = 3 as const;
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

export function pickPointColor(excludedColors: PointColor[] = []): PointColor {
  const available = POINT_COLOR_ORDER.filter((color) => !excludedColors.includes(color));
  const pool = available.length > 0 ? available : POINT_COLOR_ORDER;

  return pool[Math.floor(Math.random() * pool.length)];
}

export const beatSchema = z.object({
  content: z.string(),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  leadingBreak: z.boolean().default(false),
});
export type Beat = z.infer<typeof beatSchema>;

export const pointSchema = z.object({
  beats: z.array(beatSchema).default([]),
  color: pointColorSchema.default("yellow"),
  id: z.string(),
  label: z.string().trim().max(STRUCTURE_LABEL_MAX_LENGTH).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
});
export type Point = z.infer<typeof pointSchema>;

export const sectionSchema = z.object({
  id: z.string(),
  points: z.array(pointSchema).default([]),
  title: z.string().trim().max(120),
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
  sectionId: z.string(),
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
  rationale: z.string().trim().min(1).max(240).optional(),
  sectionId: z.string(),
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

export function createEmptyBeat(partial?: Partial<Beat>): Beat {
  return beatSchema.parse({
    content: "",
    id: createId("beat"),
    labelStatus: "fresh",
    leadingBreak: false,
    ...partial,
  });
}

export function createEmptyPoint(partial?: Partial<Point>): Point {
  return pointSchema.parse({
    beats: [createEmptyBeat()],
    color: pickPointColor(),
    id: createId("point"),
    labelStatus: "fresh",
    ...partial,
  });
}

export function createEmptySection(partial?: Partial<Section>): Section {
  return sectionSchema.parse({
    id: createId("section"),
    points: [createEmptyPoint()],
    title: "",
    ...partial,
  });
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

function normalizeSectionRecord(section: Partial<Section>): Record<string, unknown> {
  return {
    ...section,
    title: section.title?.trim() ?? "",
  };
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
  const normalizedDocuments = unexpiredDocuments.map((document) =>
    normalizeDocumentRecord(document, rootFolder.id, folderIds),
  );
  const documentIds = new Set(normalizedDocuments.map((document) => document.id));
  const normalizedComments = snapshot.comments
    .map((comment) => commentThreadSchema.parse(comment))
    .filter((comment) => documentIds.has(comment.documentId));
  const commentIds = new Set(normalizedComments.map((comment) => comment.id));

  return workspaceSnapshotSchema.parse({
    ...snapshot,
    comments: normalizedComments,
    documents: normalizedDocuments,
    folders: normalizedFolders,
    suggestions: snapshot.suggestions
      .map((suggestion) => suggestionSchema.parse(suggestion))
      .filter((suggestion) => documentIds.has(suggestion.documentId) && commentIds.has(suggestion.commentId)),
    version: WORKSPACE_SNAPSHOT_VERSION,
  });
}
