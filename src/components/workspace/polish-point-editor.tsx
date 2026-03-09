"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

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
  activeDraftSelection?: {
    end: number;
    start: number;
  } | null;
  className?: string;
  comments?: Array<{
    end: number;
    id: string;
    start: number;
  }>;
  activeCommentId?: string | null;
  onChange: (nextText: string) => void;
  onActiveCommentPositionChange?: (
    position: {
      commentId: string;
      overlayLeft: number;
      overlayTop: number;
    } | null,
  ) => void;
  onCommentClick?: (comment: {
    commentId: string;
    overlayLeft: number;
    overlayTop: number;
    pointId: string;
  }) => void;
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

type CommentOverlay = {
  end: number;
  hitRects: HighlightRect[];
  id: string;
  rects: HighlightRect[];
  start: number;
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

  const containerRect = container.getBoundingClientRect();
  const charRects: HighlightRect[] = [];
  const range = document.createRange();

  for (let position = from; position < to; position += 1) {
    const start = editor.view.domAtPos(position);
    const end = editor.view.domAtPos(position + 1);

    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);

    const rect = Array.from(range.getClientRects()).find(
      (candidate) => candidate.width > 0 && candidate.height > 0,
    );

    if (!rect) {
      continue;
    }

    charRects.push({
      height: rect.height,
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
    });
  }

  return mergeCharacterRects(charRects);
}

function mergeCharacterRects(rects: HighlightRect[]) {
  if (rects.length === 0) {
    return rects;
  }

  const merged: HighlightRect[] = [];

  for (const rect of rects) {
    const previous = merged.at(-1);

    if (!previous) {
      merged.push({ ...rect });
      continue;
    }

    const sameLine =
      Math.abs(previous.top - rect.top) <= 1 && Math.abs(previous.height - rect.height) <= 1;
    const touching =
      rect.left <= previous.left + previous.width + 1;

    if (sameLine && touching) {
      previous.width = Math.max(previous.width, rect.left + rect.width - previous.left);
      previous.height = Math.max(previous.height, rect.height);
      previous.top = Math.min(previous.top, rect.top);
      continue;
    }

    merged.push({ ...rect });
  }

  return merged;
}

function getEditorLineHeight(editor: NonNullable<ReturnType<typeof useEditor>>) {
  const editorElement = editor.view.dom as HTMLElement;
  const lineHeight = Number.parseFloat(window.getComputedStyle(editorElement).lineHeight);

  return Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : null;
}

function expandRectsToLineHeight(
  rects: HighlightRect[],
  lineHeight: number | null,
) {
  if (!lineHeight) {
    return rects;
  }

  return rects.map((rect) => {
    const verticalInset = Math.max(0, (lineHeight - rect.height) / 2);

    return {
      ...rect,
      height: Math.max(rect.height, lineHeight),
      top: Math.max(0, rect.top - verticalInset),
    };
  });
}

function getOverlayPosition(
  rects: HighlightRect[],
  container: HTMLDivElement | null,
  overlayWidth = 272,
) {
  const wrapperRect = container?.getBoundingClientRect();
  const lastRect = rects.at(-1);

  return {
    overlayLeft:
      wrapperRect && lastRect ? Math.max(16, Math.min(lastRect.left, wrapperRect.width - overlayWidth)) : 16,
    overlayTop: lastRect ? lastRect.top + lastRect.height + 12 : 16,
  };
}

export function PolishPointEditor({
  activeDraftSelection,
  activeCommentId,
  className,
  comments = [],
  onChange,
  onActiveCommentPositionChange,
  onCommentClick,
  onSelectionChange,
  placeholder = "Refine the paragraph without breaking the point boundary.",
  pointId,
  sectionId,
  text,
}: PolishPointEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSentence, setHoveredSentence] = useState<SentenceSpan | null>(null);
  const [hoverRects, setHoverRects] = useState<HighlightRect[]>([]);
  const [hoveredCommentId, setHoveredCommentId] = useState<string | null>(null);
  const [commentOverlays, setCommentOverlays] = useState<CommentOverlay[]>([]);
  const [draftSelectionRects, setDraftSelectionRects] = useState<HighlightRect[]>([]);
  const isPointerDownRef = useRef(false);
  const lastEmittedCommentPositionRef = useRef<string | null>(null);
  const emitActiveCommentPositionChange = useEffectEvent(
    (position: { commentId: string; overlayLeft: number; overlayTop: number } | null) => {
      onActiveCommentPositionChange?.(position);
    },
  );
  const editor = useEditor({
    content: textToEditorHtml(text),
    editorProps: {
      attributes: {
        class: "polish-point-editor-content min-h-28 font-serif text-ink",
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

  useEffect(() => {
    if (!editor) {
      return;
    }

    const updateCommentOverlays = () => {
      const container = containerRef.current;

      if (!container) {
        return;
      }

      setCommentOverlays(
        comments
          .map((comment) => {
            const from = getDocPosForTextOffset(editor, comment.start);
            const to = getDocPosForTextOffset(editor, comment.end);
            const lineHeight = getEditorLineHeight(editor);
            const rects = to > from ? getRangeClientRects(editor, container, from, to) : [];
            const hitRects = expandRectsToLineHeight(rects, lineHeight);

            return {
              ...comment,
              hitRects,
              rects,
            };
          })
          .filter((comment) => comment.rects.length > 0),
      );
    };

    const frame = window.requestAnimationFrame(updateCommentOverlays);
    const resizeObserver = new ResizeObserver(() => {
      updateCommentOverlays();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    window.addEventListener("resize", updateCommentOverlays);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateCommentOverlays);
    };
  }, [comments, editor, text]);

  useEffect(() => {
    if (!activeCommentId) {
      if (lastEmittedCommentPositionRef.current !== null) {
        lastEmittedCommentPositionRef.current = null;
        emitActiveCommentPositionChange(null);
      }
      return;
    }

    const activeComment = commentOverlays.find((comment) => comment.id === activeCommentId);

    if (!activeComment) {
      return;
    }

    const { overlayLeft, overlayTop } = getOverlayPosition(activeComment.rects, containerRef.current, 640);
    const roundedOverlayLeft = Math.round(overlayLeft);
    const roundedOverlayTop = Math.round(overlayTop);
    const positionKey = `${activeComment.id}:${roundedOverlayLeft}:${roundedOverlayTop}`;

    if (lastEmittedCommentPositionRef.current === positionKey) {
      return;
    }

    lastEmittedCommentPositionRef.current = positionKey;
    emitActiveCommentPositionChange({
      commentId: activeComment.id,
      overlayLeft: roundedOverlayLeft,
      overlayTop: roundedOverlayTop,
    });
  }, [activeCommentId, commentOverlays]);

  useEffect(() => {
    if (!editor || !activeDraftSelection) {
      return;
    }

    const updateDraftSelectionRects = () => {
      const container = containerRef.current;

      if (!container) {
        return;
      }

      const from = getDocPosForTextOffset(editor, activeDraftSelection.start);
      const to = getDocPosForTextOffset(editor, activeDraftSelection.end);
      setDraftSelectionRects(
        to > from ? getRangeClientRects(editor, container, from, to) : [],
      );
    };

    const frame = window.requestAnimationFrame(updateDraftSelectionRects);
    const resizeObserver = new ResizeObserver(() => {
      updateDraftSelectionRects();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    window.addEventListener("resize", updateDraftSelectionRects);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateDraftSelectionRects);
    };
  }, [activeDraftSelection, editor, text]);

  const findCommentAtPointer = (clientX: number, clientY: number) => {
    const containerRect = containerRef.current?.getBoundingClientRect();

    if (!containerRect) {
      return null;
    }

    const localX = clientX - containerRect.left;
    const localY = clientY - containerRect.top;
    const overlays = [...commentOverlays].sort((left, right) => {
      if (left.id === activeCommentId) {
        return -1;
      }

      if (right.id === activeCommentId) {
        return 1;
      }

      return left.start - right.start;
    });

    return (
      overlays.find((comment) =>
        comment.hitRects.some(
          (rect) =>
            localX >= rect.left &&
            localX <= rect.left + rect.width &&
            localY >= rect.top &&
            localY <= rect.top + rect.height,
        ),
      ) ?? null
    );
  };

  return (
    <div ref={containerRef} className={cn("relative bg-transparent px-0 py-4", className)}>
      {activeDraftSelection && draftSelectionRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {draftSelectionRects.map((rect, index) => (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-draft-${index}`}
              className="absolute rounded-[4px] border-b-2 border-b-amber-700 bg-amber-200/70"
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
      {commentOverlays.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {commentOverlays.map((comment) =>
            comment.rects.map((rect, index) => {
              const isActive = comment.id === activeCommentId || comment.id === hoveredCommentId;

              return (
                <div
                  key={`${comment.id}-${rect.left}-${rect.top}-${rect.width}-${index}`}
                  className={cn(
                    "absolute rounded-[4px] border-b-2 transition-colors",
                    isActive
                      ? "border-b-amber-700 bg-amber-200/80"
                      : "border-b-amber-600/80 bg-amber-200/45",
                  )}
                  style={{
                    height: `${rect.height}px`,
                    left: `${rect.left}px`,
                    top: `${rect.top}px`,
                    width: `${rect.width}px`,
                  }}
                />
              );
            }),
          )}
        </div>
      ) : null}
      {hoverRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {hoverRects.map((rect, index) => (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-${index}`}
              className="absolute rounded-[3px] bg-amber-200/45"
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
            setHoveredCommentId(null);
            setHoveredSentence(null);
            setHoverRects([]);
          }
        }}
        onMouseMove={(event) => {
          if (!editor || isPointerDownRef.current) {
            return;
          }

          const hoveredComment = findCommentAtPointer(event.clientX, event.clientY);

          if (hoveredComment) {
            setHoveredCommentId(hoveredComment.id);
            setHoveredSentence(null);
            setHoverRects([]);
            return;
          }

          setHoveredCommentId(null);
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
            setHoveredCommentId(null);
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
            setHoveredCommentId(null);
            setHoveredSentence(null);
            setHoverRects([]);
            return;
          }

          const from = getDocPosForTextOffset(editor, sentence.start);
          const to = getDocPosForTextOffset(editor, sentence.end);
          setHoveredSentence(sentence);
          setHoverRects(getRangeClientRects(editor, containerRef.current, from, to));
        }}
        onMouseUp={(event) => {
          isPointerDownRef.current = false;

          if (!editor) {
            return;
          }

          const hoveredComment = findCommentAtPointer(event.clientX, event.clientY);

          if (hoveredComment) {
            setHoveredCommentId(hoveredComment.id);
            const { overlayLeft, overlayTop } = getOverlayPosition(
              hoveredComment.rects,
              containerRef.current,
              640,
            );
            window.getSelection()?.removeAllRanges();
            setHoveredSentence(null);
            setHoverRects([]);
            onSelectionChange(null);
            onCommentClick?.({
              commentId: hoveredComment.id,
              overlayLeft,
              overlayTop,
              pointId,
            });
            return;
          }

          setHoveredCommentId(null);
          if (!hoveredSentence) {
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
