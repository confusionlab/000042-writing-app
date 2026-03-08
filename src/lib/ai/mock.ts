import {
  type OutlineInput,
  type OutlineResult,
  type RefreshLabelsInput,
  type RefreshLabelsResult,
  type ReviewInput,
  type ReviewResult,
  type RewriteInput,
  type RewriteResult,
  type StructureInput,
  type StructureResult,
} from "./schemas";

function splitIntoSentences(text: string) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function titleFromSentence(sentence: string) {
  const cleaned = sentence.replace(/[.?!]+$/, "");
  const words = cleaned.split(/\s+/).slice(0, 6);
  return words
    .map((word, index) => (index === 0 ? capitalize(word) : word.toLowerCase()))
    .join(" ");
}

function capitalize(value: string) {
  if (!value.length) {
    return value;
  }

  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

function labelFromText(text: string) {
  const sentence = text.replace(/[.?!]+$/, "");
  const words = sentence.split(/\s+/).slice(0, 4);
  return words.map((word, index) => (index === 0 ? capitalize(word) : word.toLowerCase())).join(" ");
}

export function generateMockOutline(input: OutlineInput): OutlineResult {
  const paragraphs = input.freeform
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const sections = paragraphs.reduce<OutlineResult["sections"]>((accumulator, paragraph, index) => {
    const sentences = splitIntoSentences(paragraph);
    const titleSeed = sentences[0] ?? paragraph;
    const beats = (sentences.length ? sentences : [paragraph]).map((sentence, sentenceIndex) => ({
      content: sentence,
      label: labelFromText(sentence),
      leadingBreak: sentenceIndex > 0 && sentence.length < 60,
    }));

    if (index % 2 === 0) {
      accumulator.push({
        points: [],
        title: titleFromSentence(titleSeed),
      });
    }

    accumulator.at(-1)?.points.push({
      beats,
      label: labelFromText(titleSeed),
    });

    return accumulator;
  }, []);

  const leadSentence = splitIntoSentences(paragraphs[0] ?? input.freeform)[0] ?? "Untitled draft";

  return {
    sections: sections.length
      ? sections
      : [
          {
            points: [
              {
                beats: [
                  {
                    content: input.freeform.trim(),
                    label: "Imported note",
                    leadingBreak: false,
                  },
                ],
                label: "Raw material",
              },
            ],
            title: "Imported Draft",
          },
        ],
    thesis: `${leadSentence.replace(/[.?!]+$/, "")}.`,
    title: titleFromSentence(leadSentence),
    tone: input.preferredTone.length
      ? input.preferredTone
      : ["Precise", "Reflective", "Calm", "Editorial"],
  };
}

export function generateMockRewrite(input: RewriteInput): RewriteResult {
  const base = input.selectedText.replace(/\s+/g, " ").trim();
  const options = [
    {
      content: `${base.replace(/\bvery\b/gi, "").replace(/\breally\b/gi, "").trim()}`,
      label: "Tighter line",
      rationale: "Cuts filler and keeps the sentence closer to the instruction.",
    },
    {
      content: `${base.replace(/,? and /g, ", then ").replace(/\bthing\b/gi, "move")}`,
      label: "More concrete",
      rationale: "Pushes the line away from abstraction by naming a clearer action.",
    },
    {
      content: `${base} This keeps the paragraph pointed back toward the thesis.`,
      label: "Tie to thesis",
      rationale: "Explicitly reconnects the passage to the document's stated purpose.",
    },
    {
      content: `${base.split(" ").slice(0, Math.max(6, Math.floor(base.split(" ").length * 0.7))).join(" ")}.`,
      label: "More restrained",
      rationale: "Shortens the move so the paragraph stays measured instead of over-explaining.",
    },
    {
      content: `${capitalize(base)} That pressure is the point of the passage.`,
      label: "Sharper emphasis",
      rationale: "Adds a stronger closing turn without changing the paragraph's direction.",
    },
  ];

  return {
    options: options.slice(0, input.optionCount),
  };
}

export function generateMockReview(input: ReviewInput): ReviewResult {
  const comments = input.points.slice(0, 3).map((point, index) => {
    const selectedText = splitIntoSentences(point.text)[0] ?? point.text;

    return {
      diagnosis:
        index === 0
          ? "The opening move is strong, but it could name the stakes faster."
          : "This paragraph carries the idea, but one line still feels more abstract than the rest.",
      instruction:
        index === 0
          ? "Make the opening more direct and tie it to the thesis sooner."
          : "Sharpen the key sentence and keep the tone restrained.",
      pointId: point.id,
      sectionId: point.sectionId,
      selectedText,
      suggestions: generateMockRewrite({
        documentTitle: input.documentTitle,
        instruction: "Sharpen the sentence and keep it restrained.",
        optionCount: input.optionCount,
        point,
        selectedText,
        thesis: input.thesis,
        tone: input.tone,
      }).options,
    };
  });

  return { comments };
}

export function generateMockStructure(input: StructureInput): StructureResult {
  const sections = input.points.reduce<OutlineResult["sections"]>((accumulator, point, index) => {
    if (index % 2 === 0) {
      accumulator.push({
        points: [],
        title: point.sectionTitle,
      });
    }

    const sentences = splitIntoSentences(point.text);
    accumulator.at(-1)?.points.push({
      beats: (sentences.length ? sentences : [point.text]).map((sentence, sentenceIndex) => ({
        content: sentence,
        label: labelFromText(sentence),
        leadingBreak: sentenceIndex > 0 && sentence.length < 72,
      })),
      label: labelFromText(point.text),
    });

    return accumulator;
  }, []);

  return {
    highlights: [
      "One paragraph is carrying more than one move and would read cleaner as separate beats.",
      "Several point labels can become more functional if they describe intent instead of prose.",
      "The middle section can turn sooner toward the thesis instead of extending setup.",
    ],
    proposal: {
      sections,
      thesis: input.thesis,
      title: input.documentTitle,
      tone: input.tone.length ? input.tone : ["Precise", "Measured", "Editorial"],
    },
    summary:
      "The proposal keeps the overall argument intact, but tightens labels and redistributes overloaded paragraphs.",
  };
}

export function generateMockLabelRefresh(input: RefreshLabelsInput): RefreshLabelsResult {
  return {
    points: input.points.map((point) => ({
      beats: splitIntoSentences(point.text).map((sentence) => ({
        label: labelFromText(sentence),
        pointId: point.id,
        text: sentence,
      })),
      label: labelFromText(point.text),
      pointId: point.id,
    })),
  };
}
