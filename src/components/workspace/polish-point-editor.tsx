"use client";

import { useEffect, useRef, useState } from "react";

import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";

import { cn } from "@/lib/utils";

type SelectionPayload = {
  end: number;
  overlayLeft: number;
  overlayTop: number;
  pointId: string;
  sectionId: string;
  start: number;
  text: string;
};

type PolishPointEditorProps = {
  className?: string;
  onChange: (nextText: string) => void;
  onSelectionChange: (selection: SelectionPayload | null) => void;
  placeholder?: string;
  pointId: string;
  sectionId: string;
  text: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function textToEditorHtml(text: string) {
  return `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`;
}

type SentenceSpan = {
  end: number;
  start: number;
  text: string;
};

type HighlightRect = {
  height: number;
  left: number;
  top: number;
  width: number;
};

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

function findSentenceSpans(text: string) {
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

function getTextOffsetAtDocPos(editor: NonNullable<ReturnType<typeof useEditor>>, pos: number) {
  return editor.state.doc.textBetween(0, pos, "\n", "\n").length;
}

function getDocPosForTextOffset(editor: NonNullable<ReturnType<typeof useEditor>>, targetOffset: number) {
  let low = 0;
  let high = editor.state.doc.content.size;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const length = getTextOffsetAtDocPos(editor, middle);

    if (length < targetOffset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

function getRangeClientRects(
  editor: NonNullable<ReturnType<typeof useEditor>>,
  container: HTMLDivElement | null,
  from: number,
  to: number,
) {
  if (!container) {
    return [];
  }

  const start = editor.view.domAtPos(from);
  const end = editor.view.domAtPos(to);
  const range = document.createRange();

  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);

  const containerRect = container.getBoundingClientRect();

  return Array.from(range.getClientRects())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({
      height: rect.height,
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
    }));
}

function getOverlayPosition(rects: HighlightRect[], container: HTMLDivElement | null) {
  const wrapperRect = container?.getBoundingClientRect();
  const lastRect = rects.at(-1);

  return {
    overlayLeft:
      wrapperRect && lastRect ? Math.max(16, Math.min(lastRect.left, wrapperRect.width - 272)) : 16,
    overlayTop: lastRect ? lastRect.top + lastRect.height + 12 : 16,
  };
}

export function PolishPointEditor({
  className,
  onChange,
  onSelectionChange,
  placeholder = "Refine the paragraph without breaking the point boundary.",
  pointId,
  sectionId,
  text,
}: PolishPointEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSentence, setHoveredSentence] = useState<SentenceSpan | null>(null);
  const [hoverRects, setHoverRects] = useState<HighlightRect[]>([]);
  const isPointerDownRef = useRef(false);
  const editor = useEditor({
    content: textToEditorHtml(text),
    editorProps: {
      attributes: {
        class: "min-h-28 font-serif text-ink",
        style:
          "font-size: var(--beat-label-size); line-height: var(--editorial-copy-line-height);",
      },
    },
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        heading: false,
        horizontalRule: false,
        orderedList: false,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    immediatelyRender: false,
    onSelectionUpdate: ({ editor: activeEditor }) => {
      const { selection } = activeEditor.state;

      if (selection.empty) {
        onSelectionChange(null);
        return;
      }

      setHoveredSentence(null);
      setHoverRects([]);

      const selectedText = activeEditor.state.doc
        .textBetween(selection.from, selection.to, "\n", "\n")
        .replace(/\s+/g, " ")
        .trim();

      if (!selectedText) {
        onSelectionChange(null);
        return;
      }

      const rects = getRangeClientRects(activeEditor, containerRef.current, selection.from, selection.to);
      const { overlayLeft, overlayTop } = getOverlayPosition(rects, containerRef.current);

      onSelectionChange({
        end: getTextOffsetAtDocPos(activeEditor, selection.to),
        overlayLeft,
        overlayTop,
        pointId,
        sectionId,
        start: getTextOffsetAtDocPos(activeEditor, selection.from),
        text: selectedText,
      });
    },
    onUpdate: ({ editor: activeEditor }) => {
      const nextText = activeEditor.state.doc.textBetween(
        0,
        activeEditor.state.doc.content.size,
        "\n",
        "\n",
      );
      onChange(nextText);
    },
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    const currentText = editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n", "\n");

    if (currentText !== text) {
      editor.commands.setContent(textToEditorHtml(text), {
        emitUpdate: false,
      });
    }
  }, [editor, text]);

  useEffect(() => {
    return () => {
      onSelectionChange(null);
    };
  }, [onSelectionChange]);

  return (
    <div ref={containerRef} className={cn("relative bg-transparent px-0 py-4", className)}>
      {hoverRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {hoverRects.map((rect, index) => (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-${index}`}
              className="absolute rounded-[3px] bg-sage-soft/70"
              style={{
                height: `${rect.height}px`,
                left: `${rect.left}px`,
                top: `${rect.top}px`,
                width: `${rect.width}px`,
              }}
            />
          ))}
        </div>
      ) : null}
      <div
        onMouseDown={() => {
          isPointerDownRef.current = true;
        }}
        onMouseLeave={() => {
          if (!isPointerDownRef.current) {
            setHoveredSentence(null);
            setHoverRects([]);
          }
        }}
        onMouseMove={(event) => {
          if (!editor || isPointerDownRef.current) {
            return;
          }

          const domSelection = window.getSelection();

          if (domSelection && !domSelection.isCollapsed) {
            setHoveredSentence(null);
            setHoverRects([]);
            return;
          }

          const coordinates = editor.view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });

          if (!coordinates) {
            setHoveredSentence(null);
            setHoverRects([]);
            return;
          }

          const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n", "\n");
          const offset = getTextOffsetAtDocPos(editor, coordinates.pos);
          const sentence = findSentenceSpans(text).find(
            (candidate) => offset >= candidate.start && offset <= candidate.end,
          );

          if (!sentence) {
            setHoveredSentence(null);
            setHoverRects([]);
            return;
          }

          const from = getDocPosForTextOffset(editor, sentence.start);
          const to = getDocPosForTextOffset(editor, sentence.end);
          setHoveredSentence(sentence);
          setHoverRects(getRangeClientRects(editor, containerRef.current, from, to));
        }}
        onMouseUp={() => {
          isPointerDownRef.current = false;

          if (!editor || !hoveredSentence) {
            return;
          }

          const domSelection = window.getSelection();

          if (domSelection && !domSelection.isCollapsed) {
            return;
          }

          const { selection } = editor.state;

          if (!selection.empty) {
            return;
          }

          editor.commands.setTextSelection({
            from: getDocPosForTextOffset(editor, hoveredSentence.start),
            to: getDocPosForTextOffset(editor, hoveredSentence.end),
          });
          editor.commands.focus();
        }}
      >
      <EditorContent editor={editor} />
      </div>
    </div>
  );
}
