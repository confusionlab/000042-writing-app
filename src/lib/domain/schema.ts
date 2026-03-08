import { z } from "zod";

import { createId, slugify } from "@/lib/utils";

export const WORKSPACE_ROOT_NAME = "Workspace";
export const WORKSPACE_SNAPSHOT_VERSION = 2 as const;
export const DEFAULT_DOCUMENT_TITLE = "Untitled draft";

export const editorModeSchema = z.enum(["outline", "write", "polish"]);
export type EditorMode = z.infer<typeof editorModeSchema>;

export const labelStatusSchema = z.enum(["fresh", "stale"]);
export type LabelStatus = z.infer<typeof labelStatusSchema>;

export const beatSchema = z.object({
  content: z.string(),
  id: z.string(),
  label: z.string().trim().max(80).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
  leadingBreak: z.boolean().default(false),
});
export type Beat = z.infer<typeof beatSchema>;

export const pointSchema = z.object({
  beats: z.array(beatSchema).default([]),
  id: z.string(),
  label: z.string().trim().max(80).optional(),
  labelStatus: labelStatusSchema.default("fresh"),
});
export type Point = z.infer<typeof pointSchema>;

export const sectionSchema = z.object({
  id: z.string(),
  points: z.array(pointSchema).default([]),
  title: z.string().trim().min(1).max(120),
});
export type Section = z.infer<typeof sectionSchema>;

export const documentSchema = z.object({
  createdAt: z.string(),
  folderId: z.string(),
  id: z.string(),
  sections: z.array(sectionSchema).default([]),
  thesis: z.string().max(280).default(""),
  title: z.string().trim().min(1).max(140),
  tone: z.array(z.string().trim().min(1).max(48)).default([]),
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
  updatedAt: z.string(),
});
export type Folder = z.infer<typeof folderSchema>;

export const commentAnchorSchema = z.object({
  beatIds: z.array(z.string()).default([]),
  end: z.number().int().min(0),
  selectedText: z.string().default(""),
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
  suggestionStatus: z.enum(["failed", "pending", "ready"]).default("pending"),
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
  label: z.string().trim().min(1).max(80),
  pointId: z.string(),
  rationale: z.string().trim().min(1).max(240),
  sectionId: z.string(),
  status: z.enum(["accepted", "ready", "rejected"]).default("ready"),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export const revisionSettingsSchema = z.object({
  autoGenerateSuggestions: z.boolean().default(true),
  optionsPerComment: z.number().int().min(3).max(5).default(3),
  preferredModel: z.string().default("openai/gpt-4.1-mini"),
});
export type RevisionSettings = z.infer<typeof revisionSettingsSchema>;

export const workspaceSnapshotSchema = z.object({
  comments: z.array(commentThreadSchema).default([]),
  documents: z.array(documentSchema).default([]),
  folders: z.array(folderSchema).default([]),
  settings: revisionSettingsSchema.default({
    autoGenerateSuggestions: true,
    optionsPerComment: 4,
    preferredModel: "openai/gpt-4.1-mini",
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
    id: createId("point"),
    labelStatus: "fresh",
    ...partial,
  });
}

export function createEmptySection(partial?: Partial<Section>): Section {
  return sectionSchema.parse({
    id: createId("section"),
    points: [createEmptyPoint()],
    title: "Untitled section",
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

export function createDocumentSlug(document: Pick<WritingDocument, "title">) {
  return slugify(document.title) || "untitled-draft";
}

function normalizeSectionRecord(section: Partial<Section>): Record<string, unknown> {
  return {
    ...section,
    title: section.title?.trim() || "Untitled section",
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
  let rootFolder =
    folders.find((folder) => !folder.parentId && folder.name === WORKSPACE_ROOT_NAME) ??
    folders.find((folder) => !folder.parentId);

  if (!rootFolder) {
    rootFolder = createFolder(WORKSPACE_ROOT_NAME);
    folders.unshift(rootFolder);
  }

  const normalizedFolders = folders.map((folder) => {
    if (folder.id === rootFolder.id) {
      return folder.parentId ? { ...folder, parentId: undefined } : folder;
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

  return workspaceSnapshotSchema.parse({
    ...snapshot,
    documents: snapshot.documents.map((document) =>
      normalizeDocumentRecord(document, rootFolder.id, folderIds),
    ),
    folders: normalizedFolders,
    version: WORKSPACE_SNAPSHOT_VERSION,
  });
}
