import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { requireUserId } from "./auth";
import { sectionValidator } from "./model";

export const list = query({
  args: {
    folderId: v.optional(v.id("folders")),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);

    if (args.folderId) {
      return ctx.db
        .query("documents")
        .withIndex("by_user_folder", (query) =>
          query.eq("userId", userId).eq("folderId", args.folderId!),
        )
        .collect();
    }

    return ctx.db.query("documents").withIndex("by_user", (query) => query.eq("userId", userId)).collect();
  },
});

export const getWorkspace = query({
  args: {
    documentId: v.optional(v.id("documents")),
    folderId: v.optional(v.id("folders")),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const folders = await ctx.db
      .query("folders")
      .withIndex("by_user", (query) => query.eq("userId", userId))
      .collect();

    const documents = args.folderId
      ? await ctx.db
          .query("documents")
          .withIndex("by_user_folder", (query) =>
            query.eq("userId", userId).eq("folderId", args.folderId!),
          )
          .collect()
      : await ctx.db.query("documents").withIndex("by_user", (query) => query.eq("userId", userId)).collect();

    const document = args.documentId ? await ctx.db.get(args.documentId) : null;
    const comments =
      document && document.userId === userId
        ? await ctx.db.query("comments").withIndex("by_document", (query) => query.eq("documentId", document._id)).collect()
        : [];
    const suggestions =
      document && document.userId === userId
        ? await ctx.db
            .query("suggestions")
            .withIndex("by_document", (query) => query.eq("documentId", document._id))
            .collect()
        : [];
    const settings = await ctx.db.query("settings").withIndex("by_user", (query) => query.eq("userId", userId)).first();

    return {
      comments,
      document: document && document.userId === userId ? document : null,
      documents,
      folders,
      settings: settings?.settings ?? {
        autoGenerateSuggestions: true,
        optionsPerComment: 4,
        preferredModel: "openai/gpt-4.1-mini",
      },
      suggestions,
    };
  },
});

export const create = mutation({
  args: {
    folderId: v.id("folders"),
    sections: v.optional(v.array(sectionValidator)),
    thesis: v.optional(v.string()),
    title: v.string(),
    tone: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const timestamp = new Date().toISOString();

    return ctx.db.insert("documents", {
      createdAt: timestamp,
      folderId: args.folderId,
      sections: args.sections ?? [],
      thesis: args.thesis ?? "",
      title: args.title,
      tone: args.tone ?? [],
      updatedAt: timestamp,
      userId,
    });
  },
});

export const upsert = mutation({
  args: {
    documentId: v.id("documents"),
    folderId: v.id("folders"),
    sections: v.array(sectionValidator),
    thesis: v.string(),
    title: v.string(),
    tone: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db.get(args.documentId);

    if (!existing || existing.userId !== userId) {
      throw new Error("Document not found.");
    }

    await ctx.db.patch(args.documentId, {
      folderId: args.folderId,
      sections: args.sections,
      thesis: args.thesis,
      title: args.title,
      tone: args.tone,
      updatedAt: new Date().toISOString(),
    });
  },
});

export const remove = mutation({
  args: {
    documentId: v.id("documents"),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db.get(args.documentId);

    if (!existing || existing.userId !== userId) {
      throw new Error("Document not found.");
    }

    const comments = await ctx.db
      .query("comments")
      .withIndex("by_document", (query) => query.eq("documentId", args.documentId))
      .collect();
    const suggestions = await ctx.db
      .query("suggestions")
      .withIndex("by_document", (query) => query.eq("documentId", args.documentId))
      .collect();

    await Promise.all([
      ...comments.map((comment) => ctx.db.delete(comment._id)),
      ...suggestions.map((suggestion) => ctx.db.delete(suggestion._id)),
      ctx.db.delete(args.documentId),
    ]);
  },
});
