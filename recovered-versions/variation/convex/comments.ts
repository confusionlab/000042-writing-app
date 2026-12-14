import { v } from "convex/values";

import { mutation } from "./_generated/server";
import { requireUserId } from "./auth";
import { commentAnchorValidator, revisionSettingsValidator } from "./model";

export const save = mutation({
  args: {
    anchor: commentAnchorValidator,
    createdAt: v.optional(v.string()),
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
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const timestamp = new Date().toISOString();

    return ctx.db.insert("comments", {
      ...args,
      createdAt: args.createdAt ?? timestamp,
      updatedAt: timestamp,
      userId,
    });
  },
});

export const replaceSuggestions = mutation({
  args: {
    commentId: v.string(),
    suggestions: v.array(
      v.object({
        content: v.string(),
        createdAt: v.optional(v.string()),
        documentId: v.string(),
        id: v.string(),
        label: v.optional(v.string()),
        pointId: v.string(),
        pointVariationId: v.optional(v.string()),
        rationale: v.optional(v.string()),
        sectionId: v.string(),
        sectionVariationId: v.optional(v.string()),
        status: v.union(v.literal("accepted"), v.literal("ready"), v.literal("rejected")),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const comment = await ctx.db
      .query("comments")
      .withIndex("by_user_id", (query) => query.eq("userId", userId).eq("id", args.commentId))
      .first();

    if (!comment || comment.userId !== userId) {
      throw new Error("Comment not found.");
    }

    const existing = await ctx.db
      .query("suggestions")
      .withIndex("by_comment", (query) => query.eq("commentId", args.commentId))
      .collect();

    await Promise.all(existing.map((suggestion) => ctx.db.delete(suggestion._id)));

    const timestamp = new Date().toISOString();

    await Promise.all(
      args.suggestions.map((suggestion, index) =>
        ctx.db.insert("suggestions", {
          commentId: args.commentId,
          content: suggestion.content,
          createdAt: suggestion.createdAt ?? timestamp,
          documentId: suggestion.documentId,
          id: suggestion.id,
          index,
          label: suggestion.label,
          pointId: suggestion.pointId,
          pointVariationId: suggestion.pointVariationId,
          rationale: suggestion.rationale,
          sectionId: suggestion.sectionId,
          sectionVariationId: suggestion.sectionVariationId,
          status: suggestion.status,
          userId,
        }),
      ),
    );

    await ctx.db.patch(comment._id, {
      suggestionStatus: args.suggestions.length ? "ready" : "failed",
      updatedAt: timestamp,
    });
  },
});

export const updateSettings = mutation({
  args: {
    settings: revisionSettingsValidator,
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db.query("settings").withIndex("by_user", (query) => query.eq("userId", userId)).first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        settings: args.settings,
        updatedAt: new Date().toISOString(),
      });
      return existing._id;
    }

    return ctx.db.insert("settings", {
      settings: args.settings,
      updatedAt: new Date().toISOString(),
      userId,
    });
  },
});
