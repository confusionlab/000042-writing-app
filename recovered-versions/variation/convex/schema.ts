import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import {
  commentThreadValidator,
  documentValidator,
  folderValidator,
  revisionSettingsValidator,
  suggestionValidator,
} from "./model";

export default defineSchema({
  comments: defineTable({
    ...commentThreadValidator.fields,
    userId: v.string(),
  })
    .index("by_document", ["documentId"])
    .index("by_user", ["userId"])
    .index("by_user_id", ["userId", "id"]),
  documents: defineTable({
    ...documentValidator.fields,
    userId: v.string(),
  })
    .index("by_folder", ["folderId"])
    .index("by_user", ["userId"])
    .index("by_user_folder", ["userId", "folderId"])
    .index("by_user_id", ["userId", "id"]),
  folders: defineTable({
    ...folderValidator.fields,
    userId: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_user_id", ["userId", "id"]),
  settings: defineTable({
    settings: revisionSettingsValidator,
    updatedAt: v.string(),
    userId: v.string(),
  }).index("by_user", ["userId"]),
  suggestions: defineTable({
    ...suggestionValidator.fields,
    userId: v.string(),
  })
    .index("by_comment", ["commentId"])
    .index("by_document", ["documentId"])
    .index("by_user", ["userId"])
    .index("by_user_id", ["userId", "id"]),
});
