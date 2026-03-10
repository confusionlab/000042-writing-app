function clampRequiredString(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  return trimmed.slice(0, maxLength).trim();
}

function clampOptionalString(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  const shortened = trimmed.slice(0, maxLength).trim();
  return shortened || undefined;
}

export function normalizeOutlineResult(raw: unknown) {
  if (!raw || typeof raw !== "object") {
    return raw;
  }

  const result = raw as {
    sections?: unknown;
    thesis?: unknown;
    title?: unknown;
    tone?: unknown;
  };

  return {
    ...result,
    sections: Array.isArray(result.sections)
      ? result.sections.map((section) => {
          if (!section || typeof section !== "object") {
            return section;
          }

          const typedSection = section as {
            points?: unknown;
            title?: unknown;
          };

          return {
            ...typedSection,
            points: Array.isArray(typedSection.points)
              ? typedSection.points.map((point) => {
                  if (!point || typeof point !== "object") {
                    return point;
                  }

                  const typedPoint = point as {
                    beats?: unknown;
                    label?: unknown;
                  };

                  return {
                    ...typedPoint,
                    beats: Array.isArray(typedPoint.beats)
                      ? typedPoint.beats.map((beat) => {
                          if (!beat || typeof beat !== "object") {
                            return beat;
                          }

                          const typedBeat = beat as {
                            content?: unknown;
                            label?: unknown;
                            leadingBreak?: unknown;
                          };

                          return {
                            ...typedBeat,
                            content: typeof typedBeat.content === "string"
                              ? typedBeat.content.trim()
                              : typedBeat.content,
                            label: clampOptionalString(typedBeat.label, 80),
                          };
                        })
                      : typedPoint.beats,
                    label: clampOptionalString(typedPoint.label, 80),
                  };
                })
              : typedSection.points,
            title: clampRequiredString(typedSection.title, 120),
          };
        })
      : result.sections,
    thesis: clampRequiredString(result.thesis, 280),
    title: clampRequiredString(result.title, 140),
    tone: Array.isArray(result.tone)
      ? result.tone
          .map((entry) => clampOptionalString(entry, 48))
          .filter((entry): entry is string => Boolean(entry))
          .slice(0, 6)
      : result.tone,
  };
}
