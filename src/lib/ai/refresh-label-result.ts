import { STRUCTURE_LABEL_MAX_LENGTH } from "@/lib/domain/limits";
import { defaultBeatLabel, defaultPointLabel } from "@/lib/domain/editor";
import { normalizeLabelText } from "@/lib/utils";

import type { RefreshLabelsInput, RefreshLabelsResult } from "./schemas";
import { refreshLabelsResultSchema } from "./schemas";

type RawBeat = {
  beatId?: unknown;
  label?: unknown;
};

type RawPoint = {
  beats?: unknown;
  label?: unknown;
  pointId?: unknown;
};

function normalizeCandidateLabel(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }

  return normalizeLabelText(value).slice(0, STRUCTURE_LABEL_MAX_LENGTH).trim();
}

function asRawPoints(raw: unknown) {
  if (Array.isArray(raw)) {
    return raw as RawPoint[];
  }

  if (!raw || typeof raw !== "object") {
    throw new Error("Label refresh output must be a JSON object or array.");
  }

  const candidate = (raw as { points?: unknown }).points;

  if (!Array.isArray(candidate)) {
    throw new Error("Label refresh output must include a points array.");
  }

  return candidate as RawPoint[];
}

function asRawBeats(raw: unknown) {
  return Array.isArray(raw) ? (raw as RawBeat[]) : [];
}

function resolveLabel(value: unknown, fallback: string, defaultLabel: string) {
  return normalizeCandidateLabel(value) || normalizeCandidateLabel(fallback) || defaultLabel;
}

function findById<T extends { [key: string]: unknown }>(
  items: T[],
  usedIndexes: Set<number>,
  idKey: keyof T,
  expectedId: string,
) {
  const index = items.findIndex(
    (item, itemIndex) => !usedIndexes.has(itemIndex) && item[idKey] === expectedId,
  );

  if (index < 0) {
    return null;
  }

  usedIndexes.add(index);
  return items[index];
}

function findByIndex<T>(items: T[], usedIndexes: Set<number>, index: number) {
  if (index < items.length && !usedIndexes.has(index)) {
    usedIndexes.add(index);
    return items[index];
  }

  return null;
}

export function parseRefreshLabelsResult(raw: unknown, input: RefreshLabelsInput) {
  const rawPoints = asRawPoints(raw);
  const usedPointIndexes = new Set<number>();
  let aiLabelCount = 0;

  const points = input.points.map((inputPoint, pointIndex) => {
    const matchedPoint =
      findById(rawPoints, usedPointIndexes, "pointId", inputPoint.id) ??
      findByIndex(rawPoints, usedPointIndexes, pointIndex);
    const pointLabel = resolveLabel(
      matchedPoint?.label,
      inputPoint.label ?? "",
      defaultPointLabel(pointIndex),
    );

    if (normalizeCandidateLabel(matchedPoint?.label)) {
      aiLabelCount += 1;
    }

    const rawBeats = asRawBeats(matchedPoint?.beats);
    const usedBeatIndexes = new Set<number>();
    const beats = inputPoint.beats.map((inputBeat, beatIndex) => {
      const matchedBeat =
        findById(rawBeats, usedBeatIndexes, "beatId", inputBeat.id) ??
        findByIndex(rawBeats, usedBeatIndexes, beatIndex);
      const label = resolveLabel(
        matchedBeat?.label,
        inputBeat.label ?? "",
        defaultBeatLabel(beatIndex),
      );

      if (normalizeCandidateLabel(matchedBeat?.label)) {
        aiLabelCount += 1;
      }

      return {
        beatId: inputBeat.id,
        label,
      };
    });

    return {
      beats,
      label: pointLabel,
      pointId: inputPoint.id,
    };
  });

  if (rawPoints.length > 0 && aiLabelCount === 0) {
    throw new Error("Label refresh output could not be aligned to the document.");
  }

  return refreshLabelsResultSchema.parse({ points });
}
