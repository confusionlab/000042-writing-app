import { v } from "convex/values";

export const beatValidator = v.object({
  activeVariationId: v.optional(v.string()),
  content: v.string(),
  id: v.string(),
  label: v.optional(v.string()),
  labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
  leadingBreak: v.boolean(),
  variations: v.optional(v.array(
    v.object({
      content: v.string(),
      id: v.string(),
      label: v.optional(v.string()),
      labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
      leadingBreak: v.boolean(),
      name: v.optional(v.string()),
    }),
  )),
});

export const pointVariationValidator = v.object({
  beats: v.array(beatValidator),
  color: v.union(
    v.literal("brown"),
    v.literal("orange"),
    v.literal("yellow"),
    v.literal("green"),
    v.literal("blue"),
    v.literal("purple"),
    v.literal("pink"),
    v.literal("red"),
    v.literal("gray"),
  ),
  id: v.string(),
  label: v.optional(v.string()),
  labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
  name: v.optional(v.string()),
});

export const pointValidator = v.object({
  activeVariationId: v.optional(v.string()),
  beats: v.array(beatValidator),
  color: v.union(
    v.literal("brown"),
    v.literal("orange"),
    v.literal("yellow"),
    v.literal("green"),
    v.literal("blue"),
    v.literal("purple"),
    v.literal("pink"),
    v.literal("red"),
    v.literal("gray"),
  ),
  id: v.string(),
  label: v.optional(v.string()),
  labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
  variations: v.optional(v.array(pointVariationValidator)),
});

export const sectionVariationValidator = v.object({
  id: v.string(),
  name: v.optional(v.string()),
  points: v.array(pointValidator),
  title: v.string(),
});

export const sectionValidator = v.object({
  activeVariationId: v.optional(v.string()),
  id: v.string(),
  points: v.array(pointValidator),
  title: v.string(),
  variations: v.optional(v.array(sectionVariationValidator)),
});

export const folderValidator = v.object({
  color: v.string(),
  createdAt: v.string(),
  description: v.optional(v.string()),
  id: v.string(),
  name: v.string(),
  parentId: v.optional(v.string()),
  trashedAt: v.optional(v.string()),
  updatedAt: v.string(),
});

export const documentValidator = v.object({
  createdAt: v.string(),
  folderId: v.string(),
  id: v.string(),
  sections: v.array(sectionValidator),
  thesis: v.string(),
  title: v.string(),
  tone: v.array(v.string()),
  trashedAt: v.optional(v.string()),
  updatedAt: v.string(),
});

export const commentAnchorValidator = v.object({
  beatIds: v.array(v.string()),
  beatVariationIds: v.optional(v.array(v.string())),
  end: v.number(),
  scope: v.union(v.literal("fragment"), v.literal("sentence")),
  selectedText: v.string(),
  sentenceEnd: v.number(),
  sentenceStart: v.number(),
  sentenceText: v.string(),
  start: v.number(),
});

export const commentThreadValidator = v.object({
  anchor: commentAnchorValidator,
  createdAt: v.string(),
  diagnosis: v.string(),
  documentId: v.string(),
  id: v.string(),
  instruction: v.string(),
  optionCount: v.number(),
  origin: v.union(v.literal("ai"), v.literal("user")),
  pointId: v.string(),
  pointVariationId: v.optional(v.string()),
  sectionId: v.string(),
  sectionVariationId: v.optional(v.string()),
  status: v.union(v.literal("accepted"), v.literal("open"), v.literal("resolved")),
  suggestionStatus: v.union(v.literal("failed"), v.literal("idle"), v.literal("pending"), v.literal("ready")),
  updatedAt: v.string(),
});

export const suggestionValidator = v.object({
  commentId: v.string(),
  content: v.string(),
  createdAt: v.string(),
  documentId: v.string(),
  id: v.string(),
  index: v.number(),
  label: v.optional(v.string()),
  pointId: v.string(),
  pointVariationId: v.optional(v.string()),
  rationale: v.optional(v.string()),
  sectionId: v.string(),
  sectionVariationId: v.optional(v.string()),
  status: v.union(v.literal("accepted"), v.literal("ready"), v.literal("rejected")),
});

export const revisionSettingsValidator = v.object({
  autoGenerateSuggestions: v.boolean(),
  optionsPerComment: v.number(),
  preferredModel: v.string(),
});

export const workspaceSnapshotValidator = v.object({
  comments: v.array(commentThreadValidator),
  documents: v.array(documentValidator),
  folders: v.array(folderValidator),
  settings: revisionSettingsValidator,
  suggestions: v.array(suggestionValidator),
  version: v.literal(4),
});
