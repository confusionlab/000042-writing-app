import { arrayMove } from "@dnd-kit/sortable";

import {
  type Beat,
  type CommentAnchor,
  createEmptyBeat,
  type Point,
  type Section,
} from "./schema";

export type BeatRange = {
  beatId: string;
  contentEnd: number;
  contentStart: number;
  leadingBreak: boolean;
  separator: string;
  separatorEnd: number;
  separatorStart: number;
};

type SentenceGroup = {
  leadingBreak: boolean;
  text: string;
};

export type SentenceSpan = {
  end: number;
  start: number;
  text: string;
};

export type CommentRewriteContext = {
  afterSelection: string;
  beforeSelection: string;
  scope: CommentAnchor["scope"];
  sentenceEnd: number;
  sentenceStart: number;
  sentenceText: string;
};

export type TextQuoteMatchOptions = {
  preferredStart?: number;
  prefixText?: string;
  suffixText?: string;
};

const ANCHOR_CONTEXT_WINDOW = 24;

export function defaultPointLabel(index: number) {
  return `Point #${index + 1}`;
}

export function defaultBeatLabel(index: number) {
  return `Beat #${index + 1}`;
}

export function reorderList<T>(items: T[], activeIndex: number, overIndex: number) {
  if (activeIndex === overIndex) {
    return items;
  }

  return arrayMove(items, activeIndex, overIndex);
}

function shouldInsertSpace(previousText: string, nextText: string) {
  const lastCharacter = previousText.trimEnd().slice(-1);
  const firstCharacter = nextText.trimStart().slice(0, 1);

  if (!lastCharacter || !firstCharacter) {
    return false;
  }

  if (/[\n\s]/.test(lastCharacter) || /[\n\s]/.test(firstCharacter)) {
    return false;
  }

  if (/[([{'"-]/.test(lastCharacter)) {
    return false;
  }

  if (/[.,;:!?)}\]'"-]/.test(firstCharacter)) {
    return false;
  }

  return true;
}

function beatSeparator(previousText: string, beat: Beat) {
  if (!previousText) {
    return "";
  }

  if (beat.leadingBreak) {
    return "\n";
  }

  return shouldInsertSpace(previousText, beat.content) ? " " : "";
}

export function pointToParagraph(point: Point) {
  let text = "";
  let cursor = 0;
  const ranges: BeatRange[] = [];

  point.beats.forEach((beat, index) => {
    const separator = index === 0 ? "" : beatSeparator(text, beat);
    const separatorStart = cursor;
    text += separator;
    cursor += separator.length;
    const contentStart = cursor;
    text += beat.content;
    cursor += beat.content.length;

    ranges.push({
      beatId: beat.id,
      contentEnd: cursor,
      contentStart,
      leadingBreak: beat.leadingBreak,
      separator,
      separatorEnd: cursor - beat.content.length,
      separatorStart,
    });
  });

  return { ranges, text };
}

function trimSentenceBounds(text: string, start: number, end: number) {
  let nextStart = start;
  let nextEnd = end;

  while (nextStart < nextEnd && /\s/.test(text[nextStart] ?? "")) {
    nextStart += 1;
  }

  while (nextEnd > nextStart && /\s/.test(text[nextEnd - 1] ?? "")) {
    nextEnd -= 1;
  }

  return {
    end: nextEnd,
    start: nextStart,
    text: text.slice(nextStart, nextEnd),
  };
}

function findSentenceSpansWithFallback(text: string) {
  const spans: SentenceSpan[] = [];
  const terminalPattern = /(?:\.\.\.|…|[.!?]+)(?:["'”’)\]]*)/;
  let cursor = 0;

  while (cursor < text.length) {
    while (cursor < text.length && /\s/.test(text[cursor] ?? "")) {
      cursor += 1;
    }

    if (cursor >= text.length) {
      break;
    }

    const start = cursor;

    while (cursor < text.length) {
      const remaining = text.slice(cursor);
      const terminalMatch = remaining.match(terminalPattern);

      if (terminalMatch?.index === 0) {
        cursor += terminalMatch[0].length;
        break;
      }

      if (text[cursor] === "\n") {
        break;
      }

      cursor += 1;
    }

    let end = cursor;

    while (end < text.length && /["'”’)\]]/.test(text[end] ?? "")) {
      end += 1;
    }

    while (end < text.length && /\s/.test(text[end] ?? "") && text[end] !== "\n") {
      end += 1;
    }

    const sentence = trimSentenceBounds(text, start, end);

    if (sentence.text) {
      spans.push(sentence);
    }

    cursor = Math.max(end, cursor + 1);

    if (text[cursor - 1] === "\n") {
      cursor = Math.max(cursor, start + 1);
    }
  }

  return spans;
}

export function findSentenceSpans(text: string) {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter !== "undefined") {
    const spans: SentenceSpan[] = [];
    const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
    let paragraphOffset = 0;

    text.split("\n").forEach((paragraph, paragraphIndex, paragraphs) => {
      if (paragraph.trim()) {
        for (const segment of segmenter.segment(paragraph)) {
          const sentence = trimSentenceBounds(
            paragraph,
            segment.index,
            segment.index + segment.segment.length,
          );

          if (sentence.text) {
            spans.push({
              end: paragraphOffset + sentence.end,
              start: paragraphOffset + sentence.start,
              text: sentence.text,
            });
          }
        }
      }

      paragraphOffset += paragraph.length;

      if (paragraphIndex < paragraphs.length - 1) {
        paragraphOffset += 1;
      }
    });

    if (spans.length > 0) {
      return spans;
    }
  }

  return findSentenceSpansWithFallback(text);
}

export function mapOffsetThroughEdit(oldText: string, nextText: string, oldOffset: number) {
  const maxSharedPrefix = Math.min(oldText.length, nextText.length);
  let prefixLength = 0;

  while (prefixLength < maxSharedPrefix && oldText[prefixLength] === nextText[prefixLength]) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  const maxSharedSuffix = Math.min(oldText.length - prefixLength, nextText.length - prefixLength);

  while (
    suffixLength < maxSharedSuffix &&
    oldText[oldText.length - 1 - suffixLength] === nextText[nextText.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  const oldEditEnd = oldText.length - suffixLength;
  const nextEditEnd = nextText.length - suffixLength;

  if (oldOffset <= prefixLength) {
    return oldOffset;
  }

  if (oldOffset >= oldEditEnd) {
    return nextEditEnd + (oldOffset - oldEditEnd);
  }

  const oldEditedLength = Math.max(oldEditEnd - prefixLength, 1);
  const nextEditedLength = Math.max(nextEditEnd - prefixLength, 0);
  const relativeProgress = (oldOffset - prefixLength) / oldEditedLength;
  return prefixLength + Math.round(relativeProgress * nextEditedLength);
}

function snapTargetsToSentenceBoundaries(targets: number[], cutPoints: number[]) {
  if (!targets.length || !cutPoints.length) {
    return [];
  }

  const snapped: number[] = [];
  const preserveBoundaryCount = cutPoints.length >= targets.length;
  let minimumIndex = 0;

  targets.forEach((target, targetIndex) => {
    const maximumIndex = preserveBoundaryCount
      ? cutPoints.length - (targets.length - targetIndex)
      : cutPoints.length - 1;

    if (minimumIndex > maximumIndex) {
      return;
    }

    let bestIndex = minimumIndex;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let index = minimumIndex; index <= maximumIndex; index += 1) {
      const distance = Math.abs(cutPoints[index] - target);

      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }

    snapped.push(cutPoints[bestIndex]);
    minimumIndex = bestIndex + 1;
  });

  return snapped;
}

function trimSegment(text: string, start: number, end: number) {
  let contentStart = start;
  let contentEnd = end;

  while (contentStart < contentEnd && /\s/.test(text[contentStart] ?? "")) {
    contentStart += 1;
  }

  while (contentEnd > contentStart && /\s/.test(text[contentEnd - 1] ?? "")) {
    contentEnd -= 1;
  }

  return {
    leadingBreak: /\n/.test(text.slice(start, contentStart)),
    text: text.slice(contentStart, contentEnd),
  };
}

function paragraphToSentenceGroups(text: string, point: Point) {
  const normalizedText = text.replace(/\r/g, "").trim();

  if (!normalizedText) {
    return [{ leadingBreak: false, text: "" }];
  }

  const previousParagraph = pointToParagraph(point);
  const previousText = previousParagraph.text.replace(/\r/g, "");
  const previousBoundaries = previousParagraph.ranges.slice(0, -1).map((range) => range.contentEnd);
  const cutPoints = findSentenceSpans(normalizedText)
    .map((span) => span.end)
    .filter((offset) => offset > 0 && offset < normalizedText.length);

  if (!cutPoints.length) {
    return [{ leadingBreak: false, text: normalizedText }];
  }

  const targetOffsets = previousBoundaries.map((offset) =>
    mapOffsetThroughEdit(previousText, normalizedText, offset),
  );
  const boundaries = snapTargetsToSentenceBoundaries(targetOffsets, cutPoints);
  const groups: SentenceGroup[] = [];
  let segmentStart = 0;

  [...boundaries, normalizedText.length].forEach((segmentEnd) => {
    const group = trimSegment(normalizedText, segmentStart, segmentEnd);

    if (group.text) {
      groups.push(group);
    }

    segmentStart = segmentEnd;
  });

  return groups.length > 0 ? groups : [{ leadingBreak: false, text: normalizedText }];
}

const TERMINAL_PUNCTUATION_BLOCK = /(?:\.\.\.|…|[.!?]+)(?:["'”’)\]]*)$/;
const LEADING_TERMINAL_PUNCTUATION_BLOCK = /^(?:\.\.\.|…|[.!?]+)(?:["'”’)\]]*)/;

function resolveReplacementOverlap(text: string, end: number, replacement: string) {
  const tail = text.slice(end);
  const trimmedReplacement = replacement.replace(/\s+$/g, "");
  let overlap = 0;
  const maxLength = Math.min(trimmedReplacement.length, tail.length);

  for (let length = maxLength; length > 0; length -= 1) {
    const replacementSuffix = trimmedReplacement.slice(-length);
    const tailPrefix = tail.slice(0, length);

    if (replacementSuffix !== tailPrefix) {
      continue;
    }

    if (/^(?:\.\.\.|…|[.!?]+|["'”’)\]])+$/.test(replacementSuffix) && /(?:\.\.\.|…|[.!?]+)/.test(replacementSuffix)) {
      overlap = length;
      break;
    }
  }

  if (overlap > 0) {
    return overlap;
  }

  const replacementEnding = trimmedReplacement.match(TERMINAL_PUNCTUATION_BLOCK)?.[0];
  const tailEnding = tail.match(LEADING_TERMINAL_PUNCTUATION_BLOCK)?.[0];

  if (replacementEnding && tailEnding) {
    return tailEnding.length;
  }

  return overlap;
}

function replaceTextRangeWithOverlap(
  text: string,
  start: number,
  end: number,
  replacement: string,
) {
  const overlap = resolveReplacementOverlap(text, end, replacement);

  return {
    nextText: `${text.slice(0, start)}${replacement}${text.slice(end + overlap)}`,
    overlap,
  };
}

function clampOffset(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function findBeatAnchorLocation(
  point: Point,
  anchor: Pick<CommentAnchor, "beatIds" | "end" | "start">,
) {
  const beatId = anchor.beatIds[0];

  if (!beatId) {
    return null;
  }

  const paragraph = pointToParagraph(point);
  const range = paragraph.ranges.find((candidate) => candidate.beatId === beatId);
  const beat = point.beats.find((candidate) => candidate.id === beatId);

  if (!range || !beat) {
    return null;
  }

  const startInBeat = clampOffset(anchor.start - range.contentStart, 0, beat.content.length);
  const endInBeat = clampOffset(anchor.end - range.contentStart, startInBeat, beat.content.length);

  return {
    beat,
    beatId,
    endInBeat,
    range,
    startInBeat,
  };
}

function scoreAnchorContextMatch(
  text: string,
  index: number,
  selectedLength: number,
  mappedStart: number,
  prefix: string,
  suffix: string,
) {
  let score = -Math.abs(index - mappedStart);

  if (prefix) {
    const candidatePrefix = text.slice(Math.max(0, index - prefix.length), index);
    score += candidatePrefix === prefix ? prefix.length * 4 : 0;
  }

  if (suffix) {
    const candidateSuffix = text.slice(index + selectedLength, index + selectedLength + suffix.length);
    score += candidateSuffix === suffix ? suffix.length * 4 : 0;
  }

  return score;
}

export function findTextQuoteBounds(
  text: string,
  selectedText: string,
  options?: TextQuoteMatchOptions,
) {
  if (!selectedText) {
    return null;
  }

  const prefixText = options?.prefixText ?? "";
  const suffixText = options?.suffixText ?? "";
  const preferredStart = options?.preferredStart ?? text.indexOf(selectedText);

  if (preferredStart >= 0 && text.slice(preferredStart, preferredStart + selectedText.length) === selectedText) {
    const candidatePrefix = text.slice(Math.max(0, preferredStart - prefixText.length), preferredStart);
    const candidateSuffix = text.slice(
      preferredStart + selectedText.length,
      preferredStart + selectedText.length + suffixText.length,
    );

    if (
      (!prefixText || candidatePrefix === prefixText) &&
      (!suffixText || candidateSuffix === suffixText)
    ) {
      return {
        end: preferredStart + selectedText.length,
        start: preferredStart,
      };
    }
  }

  let bestMatch: { end: number; score: number; start: number } | null = null;
  let searchStart = 0;

  while (searchStart <= text.length) {
    const index = text.indexOf(selectedText, searchStart);

    if (index < 0) {
      break;
    }

    const score = scoreAnchorContextMatch(
      text,
      index,
      selectedText.length,
      Math.max(0, preferredStart),
      prefixText,
      suffixText,
    );

    if (!bestMatch || score > bestMatch.score) {
      bestMatch = {
        end: index + selectedText.length,
        score,
        start: index,
      };
    }

    searchStart = index + 1;
  }

  if (!bestMatch) {
    return null;
  }

  return {
    end: bestMatch.end,
    start: bestMatch.start,
  };
}

function reanchorRangeInBeat(
  previousText: string,
  nextText: string,
  startInBeat: number,
  endInBeat: number,
  selectedText: string,
) {
  const mappedStart = clampOffset(mapOffsetThroughEdit(previousText, nextText, startInBeat), 0, nextText.length);
  const mappedEnd = clampOffset(mapOffsetThroughEdit(previousText, nextText, endInBeat), mappedStart, nextText.length);

  if (nextText.slice(mappedStart, mappedEnd) === selectedText) {
    return {
      end: mappedEnd,
      start: mappedStart,
    };
  }

  if (!selectedText) {
    return null;
  }

  return findTextQuoteBounds(nextText, selectedText, {
    preferredStart: mappedStart,
    prefixText: previousText.slice(Math.max(0, startInBeat - ANCHOR_CONTEXT_WINDOW), startInBeat),
    suffixText: previousText.slice(endInBeat, Math.min(previousText.length, endInBeat + ANCHOR_CONTEXT_WINDOW)),
  });
}

export function resegmentPoint(point: Point, paragraphText: string): Point {
  const normalizedText = paragraphText.replace(/\r/g, "").trim();
  const groups = paragraphToSentenceGroups(normalizedText, point);

  const beats = groups.map((group, index) => {
    const previousBeat = point.beats[index];
    const contentChanged = previousBeat ? previousBeat.content !== group.text : true;

    return createEmptyBeat({
      content: group.text,
      ...(previousBeat?.id ? { id: previousBeat.id } : {}),
      ...(previousBeat?.label ? { label: previousBeat.label } : {}),
      labelStatus:
        previousBeat && contentChanged && previousBeat.label ? "stale" : previousBeat?.labelStatus ?? "fresh",
      leadingBreak: group.leadingBreak,
    });
  });

  const pointHasChanged = beats.some((beat, index) => beat.content !== point.beats[index]?.content);

  return {
    ...point,
    beats,
    labelStatus: pointHasChanged && point.label ? "stale" : point.labelStatus,
  };
}

function replaceSingleBeatRange(
  point: Point,
  beatId: string,
  start: number,
  end: number,
  replacement: string,
) {
  const { ranges } = pointToParagraph(point);
  const targetRange = ranges.find((range) => range.beatId === beatId);

  if (!targetRange) {
    return point;
  }

  const nextBeats = point.beats.map((beat) => {
    if (beat.id !== beatId) {
      return beat;
    }

    const relativeStart = Math.max(0, start - targetRange.contentStart);
    const relativeEnd = Math.max(relativeStart, end - targetRange.contentStart);
    const nextContent = `${beat.content.slice(0, relativeStart)}${replacement}${beat.content.slice(relativeEnd)}`;
    const contentChanged = nextContent !== beat.content;

    return createEmptyBeat({
      ...beat,
      content: nextContent,
      labelStatus: contentChanged && beat.label ? "stale" : beat.labelStatus,
    });
  });
  const pointHasChanged = nextBeats.some((beat, index) => beat.content !== point.beats[index]?.content);

  return {
    ...point,
    beats: nextBeats,
    labelStatus: pointHasChanged && point.label ? "stale" : point.labelStatus,
  };
}

export function replaceParagraphRange(
  point: Point,
  start: number,
  end: number,
  replacement: string,
) {
  const paragraph = pointToParagraph(point);
  const touchedRanges = paragraph.ranges.filter(
    (range) => range.contentEnd > start && range.contentStart < end,
  );
  const { nextText, overlap } = replaceTextRangeWithOverlap(paragraph.text, start, end, replacement);

  if (touchedRanges.length === 1 && overlap === 0) {
    return replaceSingleBeatRange(point, touchedRanges[0].beatId, start, end, replacement);
  }

  return resegmentPoint(point, nextText.trim());
}

export function resolveSelectionAnchor(point: Point, start: number, end: number): CommentAnchor {
  const { ranges, text } = pointToParagraph(point);
  const touchedBeats = ranges
    .filter((range) => range.contentEnd > start && range.contentStart < end)
    .map((range) => point.beats.find((beat) => beat.id === range.beatId))
    .filter((beat): beat is Beat => Boolean(beat));
  const beatIds = touchedBeats.map((beat) => beat.id);
  const beatVariationIds = touchedBeats.map((beat) => beat.activeVariationId);
  const sentence =
    findSentenceSpans(text).find((span) => start >= span.start && end <= span.end) ?? {
      end,
      start,
      text: text.slice(start, end),
    };

  return {
    beatIds,
    beatVariationIds,
    end,
    scope: start === sentence.start && end === sentence.end ? "sentence" : "fragment",
    selectedText: text.slice(start, end),
    sentenceEnd: sentence.end,
    sentenceStart: sentence.start,
    sentenceText: sentence.text,
    start,
  };
}

export function resolveCommentRewriteContext(
  point: Point,
  anchor: Pick<CommentAnchor, "end" | "scope" | "sentenceEnd" | "sentenceStart" | "sentenceText" | "start">,
): CommentRewriteContext {
  const { text } = pointToParagraph(point);
  const sentenceFallback =
    findSentenceSpans(text).find((span) => anchor.start >= span.start && anchor.end <= span.end) ?? {
      end: anchor.end,
      start: anchor.start,
      text: text.slice(anchor.start, anchor.end),
    };
  const sentenceStart =
    anchor.sentenceStart >= 0 &&
    anchor.sentenceStart <= anchor.start &&
    anchor.sentenceEnd >= anchor.end &&
    anchor.sentenceEnd <= text.length
      ? anchor.sentenceStart
      : sentenceFallback.start;
  const sentenceEnd =
    anchor.sentenceStart >= 0 &&
    anchor.sentenceStart <= anchor.start &&
    anchor.sentenceEnd >= anchor.end &&
    anchor.sentenceEnd <= text.length
      ? anchor.sentenceEnd
      : sentenceFallback.end;
  const sentenceText = text.slice(sentenceStart, sentenceEnd) || anchor.sentenceText || sentenceFallback.text;

  return {
    afterSelection: text.slice(anchor.end, sentenceEnd),
    beforeSelection: text.slice(sentenceStart, anchor.start),
    scope:
      anchor.scope === "sentence" && anchor.start === sentenceStart && anchor.end === sentenceEnd
        ? "sentence"
        : "fragment",
    sentenceEnd,
    sentenceStart,
    sentenceText,
  };
}

export function reanchorCommentAnchor(
  previousPoint: Point,
  nextPoint: Point,
  anchor: CommentAnchor,
) {
  const previousLocation = findBeatAnchorLocation(previousPoint, anchor);

  if (!previousLocation) {
    return null;
  }

  const nextParagraph = pointToParagraph(nextPoint);
  const nextRange = nextParagraph.ranges.find((candidate) => candidate.beatId === previousLocation.beatId);
  const nextBeat = nextPoint.beats.find((candidate) => candidate.id === previousLocation.beatId);

  if (!nextRange || !nextBeat) {
    return null;
  }

  const nextLocalRange =
    previousLocation.beat.content === nextBeat.content
      ? {
          end: clampOffset(previousLocation.endInBeat, previousLocation.startInBeat, nextBeat.content.length),
          start: clampOffset(previousLocation.startInBeat, 0, nextBeat.content.length),
        }
      : reanchorRangeInBeat(
          previousLocation.beat.content,
          nextBeat.content,
          previousLocation.startInBeat,
          previousLocation.endInBeat,
          anchor.selectedText,
        );

  if (!nextLocalRange) {
    return null;
  }

  const nextStart = nextRange.contentStart + nextLocalRange.start;
  const nextEnd = nextRange.contentStart + nextLocalRange.end;

  if (nextEnd <= nextStart) {
    return null;
  }

  return resolveSelectionAnchor(nextPoint, nextStart, nextEnd);
}

export function pointWordCount(point: Point) {
  const { text } = pointToParagraph(point);
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function sectionWordCount(section: Section) {
  return section.points.reduce((total, point) => total + pointWordCount(point), 0);
}
