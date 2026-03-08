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
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const timestamp = new Date().toISOString();

    return ctx.db.insert("folders", {
      color: args.color ?? "sage",
      createdAt: timestamp,
      description: args.description,
      name: args.name,
      updatedAt: timestamp,
      userId,
    });
  },
});

export const rename = mutation({
  args: {
    folderId: v.id("folders"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const folder = await ctx.db.get(args.folderId);

    if (!folder || folder.userId !== userId) {
      throw new Error("Folder not found.");
    }

    await ctx.db.patch(args.folderId, {
      name: args.name,
      updatedAt: new Date().toISOString(),
    });
  },
});
