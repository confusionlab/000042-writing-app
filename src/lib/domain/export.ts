import { type WritingDocument } from "./schema";
import { pointToParagraph } from "./editor";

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
  return JSON.stringify(document, null, 2);
}
