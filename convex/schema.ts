import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import {
  commentAnchorValidator,
  revisionSettingsValidator,
  sectionValidator,
} from "./model";

export default defineSchema({
  comments: defineTable({
    anchor: commentAnchorValidator,
    createdAt: v.string(),
    diagnosis: v.string(),
    documentId: v.id("documents"),
    instruction: v.string(),
    optionCount: v.number(),
    origin: v.union(v.literal("ai"), v.literal("user")),
    pointId: v.string(),
    sectionId: v.string(),
    status: v.union(v.literal("accepted"), v.literal("open"), v.literal("resolved")),
    suggestionStatus: v.union(v.literal("failed"), v.literal("pending"), v.literal("ready")),
    updatedAt: v.string(),
    userId: v.string(),
  })
    .index("by_document", ["documentId"])
    .index("by_user", ["userId"]),
  documents: defineTable({
    createdAt: v.string(),
    folderId: v.id("folders"),
    sections: v.array(sectionValidator),
    thesis: v.string(),
    title: v.string(),
    tone: v.array(v.string()),
    updatedAt: v.string(),
    userId: v.string(),
  })
    .index("by_folder", ["folderId"])
    .index("by_user", ["userId"])
    .index("by_user_folder", ["userId", "folderId"]),
  folders: defineTable({
    color: v.string(),
    createdAt: v.string(),
    description: v.optional(v.string()),
    name: v.string(),
    updatedAt: v.string(),
    userId: v.string(),
  }).index("by_user", ["userId"]),
  settings: defineTable({
    settings: revisionSettingsValidator,
    updatedAt: v.string(),
    userId: v.string(),
  }).index("by_user", ["userId"]),
  suggestions: defineTable({
    commentId: v.id("comments"),
    content: v.string(),
    createdAt: v.string(),
    documentId: v.id("documents"),
    index: v.number(),
    label: v.string(),
    pointId: v.string(),
    rationale: v.string(),
    sectionId: v.string(),
    status: v.union(v.literal("accepted"), v.literal("ready"), v.literal("rejected")),
    userId: v.string(),
  })
    .index("by_comment", ["commentId"])
    .index("by_document", ["documentId"])
    .index("by_user", ["userId"]),
});
