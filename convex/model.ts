import { v } from "convex/values";

export const beatValidator = v.object({
  content: v.string(),
  id: v.string(),
  label: v.optional(v.string()),
  labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
  leadingBreak: v.boolean(),
});

export const pointValidator = v.object({
  beats: v.array(beatValidator),
  id: v.string(),
  label: v.optional(v.string()),
  labelStatus: v.union(v.literal("fresh"), v.literal("stale")),
});

export const sectionValidator = v.object({
  id: v.string(),
  points: v.array(pointValidator),
  title: v.string(),
});

export const commentAnchorValidator = v.object({
  beatIds: v.array(v.string()),
  end: v.number(),
  selectedText: v.string(),
  start: v.number(),
});

export const revisionSettingsValidator = v.object({
  autoGenerateSuggestions: v.boolean(),
  optionsPerComment: v.number(),
  preferredModel: v.string(),
});
