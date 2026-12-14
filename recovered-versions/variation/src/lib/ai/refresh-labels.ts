import { normalizeLabelText } from "@/lib/utils";

import type { RefreshLabelsInput, RefreshLabelsResult } from "./schemas";

export function validateRefreshLabelsResult(
  input: RefreshLabelsInput,
  result: RefreshLabelsResult,
): RefreshLabelsResult {
  const pointsById = new Map(result.points.map((point) => [point.pointId, point]));

  if (pointsById.size !== input.points.length || result.points.length !== input.points.length) {
    throw new Error("AI returned a mismatched set of points for label refresh.");
  }

  return {
    points: input.points.map((inputPoint) => {
      const resultPoint = pointsById.get(inputPoint.id);

      if (!resultPoint) {
        throw new Error(`AI did not return labels for point ${inputPoint.id}.`);
      }

      const beatsById = new Map(resultPoint.beats.map((beat) => [beat.beatId, beat]));

      if (beatsById.size !== inputPoint.beats.length || resultPoint.beats.length !== inputPoint.beats.length) {
        throw new Error(`AI returned a mismatched set of beats for point ${inputPoint.id}.`);
      }

      return {
        pointId: inputPoint.id,
        label: normalizeLabelText(resultPoint.label),
        beats: inputPoint.beats.map((inputBeat) => {
          const resultBeat = beatsById.get(inputBeat.id);

          if (!resultBeat) {
            throw new Error(`AI did not return a label for beat ${inputBeat.id}.`);
          }

          return {
            beatId: inputBeat.id,
            label: normalizeLabelText(resultBeat.label),
          };
        }),
      };
    }),
  };
}
