import { mutation, query } from "./_generated/server";
import { requireUserId } from "./auth";
import { workspaceSnapshotValidator } from "./model";

function stripSystemFields<T extends { _creationTime: number; _id: unknown; userId: string }>(document: T) {
  const { _creationTime, _id, userId, ...rest } = document;
  void _creationTime;
  void _id;
  void userId;
  return rest;
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);

    const [folders, documents, comments, suggestions, settings] = await Promise.all([
      ctx.db.query("folders").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
      ctx.db.query("documents").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
      ctx.db.query("comments").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
      ctx.db.query("suggestions").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
      ctx.db.query("settings").withIndex("by_user", (query) => query.eq("userId", userId)).first(),
    ]);

    return {
      comments: comments.map(stripSystemFields),
      documents: documents.map(stripSystemFields),
      folders: folders.map(stripSystemFields),
      settings: settings?.settings ?? {
        autoGenerateSuggestions: true,
        optionsPerComment: 3,
        preferredModel: "google/gemini-2.5-flash-lite",
      },
      suggestions: suggestions.map(stripSystemFields),
      version: 4,
    };
  },
});

export const sync = mutation({
  args: {
    snapshot: workspaceSnapshotValidator,
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const timestamp = new Date().toISOString();

    const [existingFolders, existingDocuments, existingComments, existingSuggestions, existingSettings] =
      await Promise.all([
        ctx.db.query("folders").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
        ctx.db.query("documents").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
        ctx.db.query("comments").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
        ctx.db.query("suggestions").withIndex("by_user", (query) => query.eq("userId", userId)).collect(),
        ctx.db.query("settings").withIndex("by_user", (query) => query.eq("userId", userId)).first(),
      ]);

    const existingFoldersById = new Map(existingFolders.map((folder) => [folder.id, folder]));
    const existingDocumentsById = new Map(existingDocuments.map((document) => [document.id, document]));
    const existingCommentsById = new Map(existingComments.map((comment) => [comment.id, comment]));
    const existingSuggestionsById = new Map(existingSuggestions.map((suggestion) => [suggestion.id, suggestion]));

    for (const folder of args.snapshot.folders) {
      const existing = existingFoldersById.get(folder.id);

      if (existing) {
        await ctx.db.patch(existing._id, {
          ...folder,
          userId,
        });
      } else {
        await ctx.db.insert("folders", {
          ...folder,
          userId,
        });
      }
    }

    for (const document of args.snapshot.documents) {
      const existing = existingDocumentsById.get(document.id);

      if (existing) {
        await ctx.db.patch(existing._id, {
          ...document,
          userId,
        });
      } else {
        await ctx.db.insert("documents", {
          ...document,
          userId,
        });
      }
    }

    for (const comment of args.snapshot.comments) {
      const existing = existingCommentsById.get(comment.id);

      if (existing) {
        await ctx.db.patch(existing._id, {
          ...comment,
          userId,
        });
      } else {
        await ctx.db.insert("comments", {
          ...comment,
          userId,
        });
      }
    }

    for (const suggestion of args.snapshot.suggestions) {
      const existing = existingSuggestionsById.get(suggestion.id);

      if (existing) {
        await ctx.db.patch(existing._id, {
          ...suggestion,
          userId,
        });
      } else {
        await ctx.db.insert("suggestions", {
          ...suggestion,
          userId,
        });
      }
    }

    const incomingFolderIds = new Set(args.snapshot.folders.map((folder) => folder.id));
    const incomingDocumentIds = new Set(args.snapshot.documents.map((document) => document.id));
    const incomingCommentIds = new Set(args.snapshot.comments.map((comment) => comment.id));
    const incomingSuggestionIds = new Set(args.snapshot.suggestions.map((suggestion) => suggestion.id));

    await Promise.all([
      ...existingSuggestions
        .filter((suggestion) => !incomingSuggestionIds.has(suggestion.id))
        .map((suggestion) => ctx.db.delete(suggestion._id)),
      ...existingComments
        .filter((comment) => !incomingCommentIds.has(comment.id))
        .map((comment) => ctx.db.delete(comment._id)),
      ...existingDocuments
        .filter((document) => !incomingDocumentIds.has(document.id))
        .map((document) => ctx.db.delete(document._id)),
      ...existingFolders
        .filter((folder) => !incomingFolderIds.has(folder.id))
        .map((folder) => ctx.db.delete(folder._id)),
    ]);

    if (existingSettings) {
      await ctx.db.patch(existingSettings._id, {
        settings: args.snapshot.settings,
        updatedAt: timestamp,
      });
    } else {
      await ctx.db.insert("settings", {
        settings: args.snapshot.settings,
        updatedAt: timestamp,
        userId,
      });
    }

    return { syncedAt: timestamp };
  },
});
