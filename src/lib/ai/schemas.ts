import { z } from "zod";

import {
  COMMENT_ANCHOR_CONTEXT_MAX_LENGTH,
  DOCUMENT_THESIS_MAX_LENGTH,
  STRUCTURE_LABEL_MAX_LENGTH,
} from "@/lib/domain/limits";
import { commentAnchorSchema } from "@/lib/domain/schema";

export const aiTaskSchema = z.enum([
  "outline",
  "refreshLabels",
  "reviewDocument",
  "rewriteSelection",
  "structureDocument",
]);
export type AiTask = z.infer<typeof aiTaskSchema>;

export const outlineModeSchema = z.enum(["organize", "yap"]);
export type OutlineMode = z.infer<typeof outlineModeSchema>;

export const outlineInputSchema = z.object({
  customPrompt: z.string().trim().max(280).optional(),
  freeform: z.string().trim().min(20),
  mode: outlineModeSchema.default("yap"),
  preferredTone: z.array(z.string()).default([]),
});

export const outlineResultSchema = z.object({
  sections: z.array(
    z.object({
      points: z.array(
        z.object({
          beats: z.array(
            z.object({
              content: z.string().min(1),
              label: z.string().trim().min(1).max(STRUCTURE_LABEL_MAX_LENGTH),
              leadingBreak: z.boolean().default(false),
            }),
          ),
          label: z.string().trim().min(1).max(STRUCTURE_LABEL_MAX_LENGTH),
        }),
      ),
      title: z.string().trim().min(1).max(120),
    }),
  ),
  thesis: z.string().trim().min(1).max(DOCUMENT_THESIS_MAX_LENGTH),
  title: z.string().trim().min(1).max(140),
  tone: z.array(z.string().trim().min(1).max(48)).min(1).max(6),
});

export const pointSnapshotSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  sectionId: z.string(),
  sectionTitle: z.string(),
  text: z.string().min(1),
});

export const reviewBeatSnapshotSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  text: z.string().trim().min(1),
});

export const reviewPointSnapshotSchema = pointSnapshotSchema.extend({
  beats: z.array(reviewBeatSnapshotSchema).min(1),
});

export const beatSnapshotSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  text: z.string().trim().min(1),
});

export const refreshLabelsPointSchema = pointSnapshotSchema.extend({
  beats: z.array(beatSnapshotSchema).min(1),
});

export const rewriteInputSchema = z.object({
  anchor: commentAnchorSchema.pick({
    end: true,
    scope: true,
    sentenceEnd: true,
    sentenceStart: true,
    start: true,
  }),
  baseSuggestion: z.string().trim().min(1).optional(),
  beat: reviewBeatSnapshotSchema,
  customPrompt: z.string().trim().max(320).optional(),
  documentTitle: z.string().trim().min(1),
  instruction: z.string().trim().min(1).max(320),
  optionCount: z.number().int().min(3).max(5),
  point: pointSnapshotSchema,
  rewriteContext: z.object({
    afterSelection: z.string(),
    beforeSelection: z.string(),
    sentenceText: z.string().trim().min(1),
  }),
  selectedText: z.string().trim().min(1),
  thesis: z.string().trim().max(DOCUMENT_THESIS_MAX_LENGTH),
  tone: z.array(z.string().trim().min(1).max(48)).default([]),
});

export const rewriteResultSchema = z.object({
  options: z.array(
    z.object({
      content: z.string().min(1),
    }),
  ),
});

export const reviewInputSchema = z.object({
  customPrompt: z.string().trim().max(320).optional(),
  documentTitle: z.string().trim().min(1),
  optionCount: z.number().int().min(3).max(5),
  points: z.array(reviewPointSnapshotSchema).min(1),
  thesis: z.string().trim().max(DOCUMENT_THESIS_MAX_LENGTH),
  tone: z.array(z.string().trim().min(1).max(48)).default([]),
});

export const reviewResultSchema = z.object({
  comments: z.array(
    z.object({
      beatId: z.string(),
      diagnosis: z.string().trim().min(1).max(240),
      instruction: z.string().trim().min(1).max(320),
      pointId: z.string(),
      prefixText: z.string().max(COMMENT_ANCHOR_CONTEXT_MAX_LENGTH),
      sectionId: z.string(),
      selectedText: z.string().trim().min(1),
      suffixText: z.string().max(COMMENT_ANCHOR_CONTEXT_MAX_LENGTH),
    }),
  ),
});

export const structureInputSchema = z.object({
  documentTitle: z.string().trim().min(1),
  points: z.array(pointSnapshotSchema).min(1),
  thesis: z.string().trim().max(DOCUMENT_THESIS_MAX_LENGTH),
  tone: z.array(z.string().trim().min(1).max(48)).default([]),
});

export const structureResultSchema = z.object({
  highlights: z.array(z.string().trim().min(1).max(160)).min(1).max(6),
  proposal: outlineResultSchema,
  summary: z.string().trim().min(1).max(280),
});

export const refreshLabelsInputSchema = z.object({
  points: z.array(refreshLabelsPointSchema).min(1),
});

export const refreshLabelsResultSchema = z.object({
  points: z.array(
    z.object({
      beats: z.array(
        z.object({
          beatId: z.string(),
          label: z.string().trim().min(1).max(STRUCTURE_LABEL_MAX_LENGTH),
        }),
      ),
      label: z.string().trim().min(1).max(STRUCTURE_LABEL_MAX_LENGTH),
      pointId: z.string(),
    }),
  ),
});

export type OutlineInput = z.infer<typeof outlineInputSchema>;
export type OutlineResult = z.infer<typeof outlineResultSchema>;
export type RefreshLabelsInput = z.infer<typeof refreshLabelsInputSchema>;
export type RefreshLabelsResult = z.infer<typeof refreshLabelsResultSchema>;
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewResult = z.infer<typeof reviewResultSchema>;
export type RewriteInput = z.infer<typeof rewriteInputSchema>;
export type RewriteResult = z.infer<typeof rewriteResultSchema>;
export type StructureInput = z.infer<typeof structureInputSchema>;
export type StructureResult = z.infer<typeof structureResultSchema>;
