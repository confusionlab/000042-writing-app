import { action } from "./_generated/server";

import {
  outlinePrompt,
  refreshLabelsPrompt,
  reviewPrompt,
  rewritePrompt,
  structurePrompt,
} from "../src/lib/ai/prompts";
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
import { z } from "zod";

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

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    body: JSON.stringify({
      messages: [
        { content: prompt, role: "system" },
        { content: JSON.stringify(input), role: "user" },
      ],
      model: process.env.OPENROUTER_MODEL ?? "openai/gpt-4.1-mini",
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

  return schema.parse(JSON.parse(rawContent));
}

export const generateOutline = action({
  args: {},
  handler: async (_, payload) => {
    const input = outlineInputSchema.parse(payload);
    return callStructuredAction(input, outlinePrompt, outlineResultSchema, "convex_outline");
  },
});

export const rewriteSelection = action({
  args: {},
  handler: async (_, payload) => {
    const input = rewriteInputSchema.parse(payload);
    return callStructuredAction(input, rewritePrompt, rewriteResultSchema, "convex_rewrite");
  },
});

export const reviewDocument = action({
  args: {},
  handler: async (_, payload) => {
    const input = reviewInputSchema.parse(payload);
    return callStructuredAction(input, reviewPrompt, reviewResultSchema, "convex_review");
  },
});

export const structureDocument = action({
  args: {},
  handler: async (_, payload) => {
    const input = structureInputSchema.parse(payload);
    return callStructuredAction(input, structurePrompt, structureResultSchema, "convex_structure");
  },
});

export const refreshLabels = action({
  args: {},
  handler: async (_, payload) => {
    const input = refreshLabelsInputSchema.parse(payload);
    return callStructuredAction(input, refreshLabelsPrompt, refreshLabelsResultSchema, "convex_labels");
  },
});
