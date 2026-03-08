import "server-only";

import { generateMockLabelRefresh, generateMockOutline, generateMockReview, generateMockRewrite, generateMockStructure } from "@/lib/ai/mock";
import { callStructuredAi } from "@/lib/ai/openrouter";
import {
  outlinePrompt,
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
import { serverServiceState } from "@/lib/server-env";

export async function runServerAiTask(task: unknown, payload: unknown) {
  const parsedTask = aiTaskSchema.parse(task);

  switch (parsedTask) {
    case "outline": {
      const input = outlineInputSchema.parse(payload);

      if (!serverServiceState.ai) {
        return generateMockOutline(input);
      }

      return callStructuredAi(
        {
          name: "structured_outline",
          prompt: outlinePrompt,
          schema: outlineResultSchema,
        },
        input,
      );
    }

    case "rewriteSelection": {
      const input = rewriteInputSchema.parse(payload);

      if (!serverServiceState.ai) {
        return generateMockRewrite(input);
      }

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

      if (!serverServiceState.ai) {
        return generateMockReview(input);
      }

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

      if (!serverServiceState.ai) {
        return generateMockStructure(input);
      }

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

      if (!serverServiceState.ai) {
        return generateMockLabelRefresh(input);
      }

      return callStructuredAi(
        {
          name: "refresh_labels",
          prompt: refreshLabelsPrompt,
          schema: refreshLabelsResultSchema,
        },
        input,
      );
    }

    default: {
      return aiTaskSchema.parse(parsedTask);
    }
  }
}
