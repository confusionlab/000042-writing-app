import "server-only";

import { callStructuredAi } from "@/lib/ai/openrouter";
import { validateRefreshLabelsResult } from "@/lib/ai/refresh-labels";
import {
  buildOutlinePrompt,
  refreshLabelsPrompt,
  reviewPrompt,
  rewritePrompt,
  structurePrompt,
} from "@/lib/ai/prompts";
import {
  aiTaskSchema,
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
} from "@/lib/ai/schemas";

export async function runServerAiTask(task: unknown, payload: unknown) {
  const parsedTask = aiTaskSchema.parse(task);

  switch (parsedTask) {
    case "outline": {
      const input = outlineInputSchema.parse(payload);

      return callStructuredAi(
        {
          name: "structured_outline",
          prompt: buildOutlinePrompt(input.mode),
          schema: outlineResultSchema,
        },
        input,
      );
    }

    case "rewriteSelection": {
      const input = rewriteInputSchema.parse(payload);

      return callStructuredAi(
        {
          name: "rewrite_selection",
          prompt: rewritePrompt,
          schema: rewriteResultSchema,
        },
        input,
      );
    }

    case "reviewDocument": {
      const input = reviewInputSchema.parse(payload);

      return callStructuredAi(
        {
          name: "review_document",
          prompt: reviewPrompt,
          schema: reviewResultSchema,
        },
        input,
      );
    }

    case "structureDocument": {
      const input = structureInputSchema.parse(payload);

      return callStructuredAi(
        {
          name: "structure_document",
          prompt: structurePrompt,
          schema: structureResultSchema,
        },
        input,
      );
    }

    case "refreshLabels": {
      const input = refreshLabelsInputSchema.parse(payload);

      const result = await callStructuredAi(
        {
          name: "refresh_labels",
          prompt: refreshLabelsPrompt,
          schema: refreshLabelsResultSchema,
        },
        input,
      );

      return validateRefreshLabelsResult(input, result);
    }

    default: {
      return aiTaskSchema.parse(parsedTask);
    }
  }
}
