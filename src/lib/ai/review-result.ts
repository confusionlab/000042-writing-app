import type { ReviewInput, ReviewResult } from "@/lib/ai/schemas";
import { reviewResultSchema } from "@/lib/ai/schemas";
import { COMMENT_ANCHOR_CONTEXT_MAX_LENGTH } from "@/lib/domain/limits";

type BeatContext = {
  beatId: string;
  pointId: string;
  sectionId: string;
  text: string;
};

type PointContext = {
  beats: BeatContext[];
  pointId: string;
  sectionId: string;
};

type TextMatch = {
  end: number;
  start: number;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asTrimmedString(value: unknown, maxLength: number) {
  return asString(value).trim().slice(0, maxLength).trim();
}

function clampPrefixText(value: unknown) {
  const text = asString(value);
  return text.slice(-COMMENT_ANCHOR_CONTEXT_MAX_LENGTH);
}

function clampSuffixText(value: unknown) {
  const text = asString(value);
  return text.slice(0, COMMENT_ANCHOR_CONTEXT_MAX_LENGTH);
}

function collectMatches(text: string, selectedText: string) {
  const matches: TextMatch[] = [];
  let searchStart = 0;

  while (searchStart <= text.length) {
    const index = text.indexOf(selectedText, searchStart);

    if (index < 0) {
      break;
    }

    matches.push({
      end: index + selectedText.length,
      start: index,
    });
    searchStart = index + 1;
  }

  return matches;
}

function findMatchWithContext(
  text: string,
  selectedText: string,
  prefixText: string,
  suffixText: string,
) {
  const matches = collectMatches(text, selectedText);

  if (matches.length === 0) {
    return null;
  }

  const exactContextMatches = matches.filter((match) => {
    const candidatePrefix = text.slice(Math.max(0, match.start - prefixText.length), match.start);
    const candidateSuffix = text.slice(match.end, match.end + suffixText.length);
    return candidatePrefix === prefixText && candidateSuffix === suffixText;
  });

  if (exactContextMatches.length === 1) {
    return exactContextMatches[0];
  }

  if (matches.length === 1) {
    return matches[0];
  }

  return null;
}

function buildContext(input: ReviewInput) {
  const beatById = new Map<string, BeatContext>();
  const pointById = new Map<string, PointContext>();

  input.points.forEach((point) => {
    const beats = point.beats.map((beat) => {
      const context = {
        beatId: beat.id,
        pointId: point.id,
        sectionId: point.sectionId,
        text: beat.text,
      };

      beatById.set(beat.id, context);
      return context;
    });

    pointById.set(point.id, {
      beats,
      pointId: point.id,
      sectionId: point.sectionId,
    });
  });

  return { beatById, pointById };
}

function resolveBeatContext(
  rawComment: Record<string, unknown>,
  selectedText: string,
  beatById: Map<string, BeatContext>,
  pointById: Map<string, PointContext>,
) {
  const rawBeatId = asTrimmedString(rawComment.beatId, 200);

  if (rawBeatId) {
    const directMatch = beatById.get(rawBeatId);

    if (directMatch) {
      return directMatch;
    }
  }

  const rawPointId = asTrimmedString(rawComment.pointId, 200);
  const pointContext = rawPointId ? pointById.get(rawPointId) : null;

  if (!pointContext || !selectedText) {
    return null;
  }

  const matchingBeats = pointContext.beats.filter((beat) => beat.text.includes(selectedText));
  return matchingBeats.length === 1 ? matchingBeats[0] : null;
}

function normalizeComment(
  rawComment: unknown,
  beatById: Map<string, BeatContext>,
  pointById: Map<string, PointContext>,
): ReviewResult["comments"][number] | null {
  if (!rawComment || typeof rawComment !== "object" || Array.isArray(rawComment)) {
    return null;
  }

  const comment = rawComment as Record<string, unknown>;
  const selectedText = asString(comment.selectedText).trim();

  if (!selectedText) {
    return null;
  }

  const beatContext = resolveBeatContext(comment, selectedText, beatById, pointById);

  if (!beatContext) {
    return null;
  }

  const diagnosis = asTrimmedString(comment.diagnosis, 240);
  const instruction = asTrimmedString(comment.instruction, 320);

  if (!diagnosis || !instruction) {
    return null;
  }

  const prefixText = clampPrefixText(comment.prefixText);
  const suffixText = clampSuffixText(comment.suffixText);
  const match = findMatchWithContext(beatContext.text, selectedText, prefixText, suffixText);

  if (!match) {
    return null;
  }

  return {
    beatId: beatContext.beatId,
    diagnosis,
    instruction,
    pointId: beatContext.pointId,
    prefixText: beatContext.text.slice(
      Math.max(0, match.start - COMMENT_ANCHOR_CONTEXT_MAX_LENGTH),
      match.start,
    ),
    sectionId: beatContext.sectionId,
    selectedText,
    suffixText: beatContext.text.slice(
      match.end,
      Math.min(beatContext.text.length, match.end + COMMENT_ANCHOR_CONTEXT_MAX_LENGTH),
    ),
  };
}

export function parseReviewResult(raw: unknown, input: ReviewInput) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Review output must be a JSON object.");
  }

  if (!Array.isArray((raw as { comments?: unknown }).comments)) {
    throw new Error("Review output must include a comments array.");
  }

  const rawComments = (raw as { comments: unknown[] }).comments;
  const { beatById, pointById } = buildContext(input);
  const seen = new Set<string>();
  const comments = rawComments.flatMap((rawComment) => {
    const normalized = normalizeComment(rawComment, beatById, pointById);

    if (!normalized) {
      return [];
    }

    const key = [
      normalized.beatId,
      normalized.selectedText,
      normalized.prefixText,
      normalized.suffixText,
      normalized.instruction,
    ].join("\u0000");

    if (seen.has(key)) {
      return [];
    }

    seen.add(key);
    return [normalized];
  });

  if (rawComments.length > 0 && comments.length === 0) {
    throw new Error("Review output could not be anchored to the document.");
  }

  return reviewResultSchema.parse({ comments });
}
