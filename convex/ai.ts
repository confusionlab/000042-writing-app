import { action } from "./_generated/server";
import { v } from "convex/values";

import {
  buildOutlinePrompt,
  refreshLabelsPrompt,
  reviewPrompt,
  rewritePrompt,
  structurePrompt,
} from "../src/lib/ai/prompts";
import {
  formatStructuredOutputError,
} from "../src/lib/ai/structured-output";
import { parseRefreshLabelsResult } from "../src/lib/ai/refresh-label-result";
import { parseReviewResult } from "../src/lib/ai/review-result";
import { parseRewriteResult } from "../src/lib/ai/rewrite-result";
import {
  outlineInputSchema,
  outlineResultSchema,
  refreshLabelsInputSchema,
  refreshLabelsResultSchema,
  reviewInputSchema,
  reviewResultSchema,
  rewriteInputSchema,
  rewriteResultSchema,
  structureInputSchema,
  structureResultSchema,
} from "../src/lib/ai/schemas";
import OpenAI from "openai";
import { z } from "zod";

type StructuredActionOptions<TResult> = {
  parse?: (raw: unknown) => TResult;
};

const pointSnapshotValidator = v.object({
  id: v.string(),
  label: v.optional(v.string()),
  sectionId: v.string(),
  sectionTitle: v.string(),
  text: v.string(),
});

const beatSnapshotValidator = v.object({
  id: v.string(),
  label: v.optional(v.string()),
  text: v.string(),
});

const rewriteInputValidator = v.object({
  anchor: v.object({
    end: v.number(),
    scope: v.union(v.literal("fragment"), v.literal("sentence")),
    sentenceEnd: v.number(),
    sentenceStart: v.number(),
    start: v.number(),
  }),
  baseSuggestion: v.optional(v.string()),
  beat: beatSnapshotValidator,
  customPrompt: v.optional(v.string()),
  documentTitle: v.string(),
  instruction: v.string(),
  optionCount: v.number(),
  point: pointSnapshotValidator,
  rewriteContext: v.object({
    afterSelection: v.string(),
    beforeSelection: v.string(),
    sentenceText: v.string(),
  }),
  selectedText: v.string(),
  thesis: v.string(),
  tone: v.array(v.string()),
});

const reviewInputValidator = v.object({
  customPrompt: v.optional(v.string()),
  documentTitle: v.string(),
  optionCount: v.number(),
  points: v.array(
    v.object({
      beats: v.array(beatSnapshotValidator),
      id: v.string(),
      label: v.optional(v.string()),
      sectionId: v.string(),
      sectionTitle: v.string(),
      text: v.string(),
    }),
  ),
  thesis: v.string(),
  tone: v.array(v.string()),
});

const structureInputValidator = v.object({
  documentTitle: v.string(),
  points: v.array(pointSnapshotValidator),
  thesis: v.string(),
  tone: v.array(v.string()),
});

const refreshLabelsInputValidator = v.object({
  points: v.array(
    v.object({
      beats: v.array(beatSnapshotValidator),
      id: v.string(),
      label: v.optional(v.string()),
      sectionId: v.string(),
      sectionTitle: v.string(),
      text: v.string(),
    }),
  ),
});

const outlineInputValidator = v.object({
  customPrompt: v.optional(v.string()),
  freeform: v.string(),
  mode: v.union(v.literal("organize"), v.literal("yap")),
  preferredTone: v.array(v.string()),
});

async function callStructuredAction<TSchema extends z.ZodType>(
  input: unknown,
  prompt: string,
  schema: TSchema,
  name: string,
  options?: StructuredActionOptions<z.infer<TSchema>>,
) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENROUTER_API_KEY.");
  }

  const client = new OpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      "X-Title": process.env.OPENROUTER_APP_NAME ?? "Writing App",
    },
  });
  const response = await client.chat.completions.create({
    messages: [
      { content: prompt, role: "system" },
      { content: JSON.stringify(input), role: "user" },
    ],
    model: process.env.OPENROUTER_MODEL ?? "google/gemini-2.5-flash-lite",
    response_format: {
      json_schema: {
        name,
        schema: z.toJSONSchema(schema),
        strict: true,
      },
      type: "json_schema",
    },
  });
  const rawContent = response.choices?.[0]?.message?.content;

  if (!rawContent) {
    throw new Error("OpenRouter returned an empty response.");
  }

  try {
    const parsed = JSON.parse(rawContent);
    return options?.parse ? options.parse(parsed) : schema.parse(parsed);
  } catch (error) {
    throw new Error(`Structured AI output failed validation:\n${formatStructuredOutputError(error)}`);
  }
}

export const generateOutline = action({
  args: outlineInputValidator,
  handler: async (_, payload) => {
    const input = outlineInputSchema.parse(payload);
    return callStructuredAction(
      input,
      buildOutlinePrompt(input.mode),
      outlineResultSchema,
      "convex_outline",
    );
  },
});

export const rewriteSelection = action({
  args: rewriteInputValidator,
  handler: async (_, payload) => {
    const input = rewriteInputSchema.parse(payload);
    return callStructuredAction(input, rewritePrompt, rewriteResultSchema, "convex_rewrite", {
      parse: (raw) => parseRewriteResult(raw, input),
    });
  },
});

export const reviewDocument = action({
  args: reviewInputValidator,
  handler: async (_, payload) => {
    const input = reviewInputSchema.parse(payload);
    return callStructuredAction(input, reviewPrompt, reviewResultSchema, "convex_review", {
      parse: (raw) => parseReviewResult(raw, input),
    });
  },
});

export const structureDocument = action({
  args: structureInputValidator,
  handler: async (_, payload) => {
    const input = structureInputSchema.parse(payload);
    return callStructuredAction(input, structurePrompt, structureResultSchema, "convex_structure");
  },
});

export const refreshLabels = action({
  args: refreshLabelsInputValidator,
  handler: async (_, payload) => {
    const input = refreshLabelsInputSchema.parse(payload);
    return callStructuredAction(
      input,
      refreshLabelsPrompt,
      refreshLabelsResultSchema,
      "convex_labels",
      {
        parse: (raw) => parseRefreshLabelsResult(raw, input),
      },
    );
  },
});
