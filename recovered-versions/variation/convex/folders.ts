import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { requireUserId } from "./auth";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    return ctx.db.query("folders").withIndex("by_user", (query) => query.eq("userId", userId)).collect();
  },
});

export const create = mutation({
  args: {
    color: v.optional(v.string()),
    description: v.optional(v.string()),
    id: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);

    return ctx.db.insert("folders", {
      color: args.color ?? "sage",
      createdAt: new Date().toISOString(),
      description: args.description,
      id: args.id,
      name: args.name,
      updatedAt: new Date().toISOString(),
      userId,
    });
  },
});

export const rename = mutation({
  args: {
    folderId: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const folder = await ctx.db
      .query("folders")
      .withIndex("by_user_id", (query) => query.eq("userId", userId).eq("id", args.folderId))
      .first();

    if (!folder || folder.userId !== userId) {
      throw new Error("Folder not found.");
    }

    await ctx.db.patch(folder._id, {
      name: args.name,
      updatedAt: new Date().toISOString(),
    });
  },
});
