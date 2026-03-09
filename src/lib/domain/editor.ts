import { arrayMove } from "@dnd-kit/sortable";

import { clamp } from "@/lib/utils";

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

function splitChunkIntoSentences(chunk: string) {
  return chunk
    .trim()
    .split(/(?<=[.!?])\s+(?=(?:"|“|'|\(|\[)?[A-Z0-9])/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function splitAtClause(text: string) {
  const clauseMatch = [...text.matchAll(/[,;:]\s+/g)].at(-1);

  if (clauseMatch) {
    const boundary = clauseMatch.index ?? 0;
    return [text.slice(0, boundary + 1).trim(), text.slice(boundary + 1).trim()];
  }

  const words = text.trim().split(/\s+/);

  if (words.length < 8) {
    return [text.trim()];
  }

  const midpoint = clamp(Math.floor(words.length / 2), 1, words.length - 1);
  return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
}

function rebalanceGroups(groups: SentenceGroup[], targetCount: number) {
  const working = groups.map((group) => ({ ...group }));

  while (working.length < targetCount) {
    const longestIndex = working.reduce((bestIndex, candidate, index, list) => {
      return candidate.text.length > list[bestIndex].text.length ? index : bestIndex;
    }, 0);
    const split = splitAtClause(working[longestIndex].text).filter(Boolean);

    if (split.length === 1) {
      break;
    }

    const [first, second] = split;
    const original = working[longestIndex];
    working.splice(
      longestIndex,
      1,
      { leadingBreak: original.leadingBreak, text: first },
      { leadingBreak: false, text: second },
    );
  }

  while (working.length > targetCount && working.length > 1) {
    const last = working.pop();

    if (!last) {
      break;
    }

    const previous = working[working.length - 1];
    previous.text = `${previous.text}${last.leadingBreak ? "\n" : " "}${last.text}`.trim();
  }

  return working;
}

function paragraphToSentenceGroups(text: string) {
  const chunks = text.replace(/\r/g, "").split("\n");
  const groups: SentenceGroup[] = [];

  chunks.forEach((chunk, chunkIndex) => {
    const sentences = splitChunkIntoSentences(chunk);

    if (!sentences.length && chunkIndex === 0 && !groups.length) {
      groups.push({ leadingBreak: false, text: chunk.trim() });
      return;
    }

    if (!sentences.length) {
      return;
    }

    sentences.forEach((sentence, sentenceIndex) => {
      groups.push({
        leadingBreak: chunkIndex > 0 && sentenceIndex === 0,
        text: sentence,
      });
    });
  });

  return groups.filter((group) => group.text.length > 0);
}

function chooseBeatCount(originalCount: number, sentenceCount: number, textLength: number) {
  if (sentenceCount <= 1) {
    return textLength > 160 && originalCount > 1 ? originalCount : 1;
  }

  if (originalCount <= 1) {
    return sentenceCount;
  }

  if (sentenceCount < originalCount && textLength > originalCount * 34) {
    return originalCount;
  }

  if (sentenceCount > originalCount && textLength < originalCount * 90) {
    return originalCount;
  }

  return sentenceCount;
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

export function resegmentPoint(point: Point, paragraphText: string): Point {
  const normalizedText = paragraphText.replace(/\r/g, "").trim();
  const originalCount = Math.max(point.beats.length, 1);
  const rawGroups = paragraphToSentenceGroups(normalizedText);
  const groups =
    rawGroups.length > 0
      ? rebalanceGroups(rawGroups, chooseBeatCount(originalCount, rawGroups.length, normalizedText.length))
      : [{ leadingBreak: false, text: "" }];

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

export function replaceParagraphRange(
  point: Point,
  start: number,
  end: number,
  replacement: string,
) {
  const { text } = pointToParagraph(point);
  const overlap = resolveReplacementOverlap(text, end, replacement);
  const nextText = `${text.slice(0, start)}${replacement}${text.slice(end + overlap)}`;
  return resegmentPoint(point, nextText.trim());
}

export function resolveSelectionAnchor(point: Point, start: number, end: number): CommentAnchor {
  const { ranges, text } = pointToParagraph(point);
  const beatIds = ranges
    .filter((range) => range.contentEnd > start && range.contentStart < end)
    .map((range) => range.beatId);

  return {
    beatIds,
    end,
    selectedText: text.slice(start, end),
    start,
  };
}

export function pointWordCount(point: Point) {
  const { text } = pointToParagraph(point);
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function sectionWordCount(section: Section) {
  return section.points.reduce((total, point) => total + pointWordCount(point), 0);
}
