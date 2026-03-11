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
  buildStructuredOutputRetryMessage,
  formatStructuredOutputError,
  STRUCTURED_OUTPUT_MAX_ATTEMPTS,
} from "../src/lib/ai/structured-output";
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
import { validateRefreshLabelsResult } from "../src/lib/ai/refresh-labels";
import { z } from "zod";

type StructuredMessage = {
  content: string;
  role: "assistant" | "system" | "user";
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
) {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("Missing OPENROUTER_API_KEY.");
  }

  const conversation: StructuredMessage[] = [{ content: JSON.stringify(input), role: "user" }];

  for (let attempt = 1; attempt <= STRUCTURED_OUTPUT_MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      body: JSON.stringify({
        messages: [
          { content: prompt, role: "system" },
          ...conversation,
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
      }),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
        "X-Title": process.env.OPENROUTER_APP_NAME ?? "Writing App",
      },
      method: "POST",
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content;

    if (!rawContent) {
      throw new Error("OpenRouter returned an empty response.");
    }

    try {
      return schema.parse(JSON.parse(rawContent));
    } catch (error) {
      if (attempt >= STRUCTURED_OUTPUT_MAX_ATTEMPTS) {
        throw new Error(
          `Structured AI output failed validation after ${STRUCTURED_OUTPUT_MAX_ATTEMPTS} attempts:\n${formatStructuredOutputError(error)}`,
        );
      }

      conversation.push(
        { content: rawContent, role: "assistant" },
        { content: buildStructuredOutputRetryMessage(error, attempt), role: "user" },
      );
    }
  }

  throw new Error("Structured AI output retry loop exited unexpectedly.");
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
    return callStructuredAction(input, rewritePrompt, rewriteResultSchema, "convex_rewrite");
  },
});

export const reviewDocument = action({
  args: reviewInputValidator,
  handler: async (_, payload) => {
    const input = reviewInputSchema.parse(payload);
    return callStructuredAction(input, reviewPrompt, reviewResultSchema, "convex_review");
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
    const result = await callStructuredAction(
      input,
      refreshLabelsPrompt,
      refreshLabelsResultSchema,
      "convex_labels",
    );
    return validateRefreshLabelsResult(input, result);
  },
});
