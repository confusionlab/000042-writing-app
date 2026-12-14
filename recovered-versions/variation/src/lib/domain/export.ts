import { type WritingDocument } from "./schema";
import { pointToParagraph } from "./editor";

function exportDocumentRecord(document: WritingDocument) {
  return {
    ...document,
    sections: document.sections.map((section) => ({
      id: section.id,
      points: section.points.map((point) => ({
        beats: point.beats.map((beat) => ({
          content: beat.content,
          id: beat.id,
          label: beat.label,
          labelStatus: beat.labelStatus,
          leadingBreak: beat.leadingBreak,
        })),
        color: point.color,
        id: point.id,
        label: point.label,
        labelStatus: point.labelStatus,
      })),
      title: section.title,
    })),
  };
}

export function documentToPlainText(document: WritingDocument) {
  return document.sections
    .map((section) => {
      const paragraphs = section.points
        .map((point) => pointToParagraph(point).text.trim())
        .filter(Boolean)
        .join("\n\n");

      return [section.title.trim(), paragraphs].filter(Boolean).join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

export function documentToMarkdown(document: WritingDocument) {
  return document.sections
    .map((section) => {
      const title = section.title.trim();
      const heading = title ? `## ${title}` : "";
      const paragraphs = section.points
        .map((point) => pointToParagraph(point).text.trim())
        .filter(Boolean)
        .join("\n\n");

      return [heading, paragraphs].filter(Boolean).join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

export function documentToJson(document: WritingDocument) {
  return JSON.stringify(exportDocumentRecord(document), null, 2);
}
