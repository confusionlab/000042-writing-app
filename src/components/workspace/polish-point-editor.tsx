"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import Placeholder from "@tiptap/extension-placeholder";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";

import { type BeatRange } from "@/lib/domain/editor";
import { cn } from "@/lib/utils";
import { getTrackedHistoryAttributes } from "@/lib/workspace/history-targets";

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
  beatRanges: BeatRange[];
  className?: string;
  comments?: Array<{
    end: number;
    highlightTone?: "green" | "neutral" | "orange";
    id: string;
    start: number;
  }>;
  activeCommentId?: string | null;
  onBeatChange: (change: { beatId: string; content: string }) => void;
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

type HighlightRect = {
  height: number;
  left: number;
  top: number;
  width: number;
};

type CommentOverlay = {
  end: number;
  highlightTone: "green" | "neutral" | "orange";
  hitRects: HighlightRect[];
  id: string;
  rects: HighlightRect[];
  start: number;
};

type BeatSelection = {
  beat: BeatRange;
  end: number;
  start: number;
};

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

function getBeatAtOffset(beatRanges: BeatRange[], offset: number) {
  const exactStartMatch = beatRanges.find((range) => offset === range.contentStart);

  if (exactStartMatch) {
    return exactStartMatch;
  }

  return beatRanges.find((range) => offset > range.contentStart && offset <= range.contentEnd) ?? null;
}

function clampSelectionToBeat(
  beatRanges: BeatRange[],
  anchorOffset: number,
  start: number,
  end: number,
  preferredBeatId?: string | null,
): BeatSelection | null {
  const anchorBeat =
    (preferredBeatId ? beatRanges.find((range) => range.beatId === preferredBeatId) ?? null : null) ??
    getBeatAtOffset(beatRanges, anchorOffset);

  if (!anchorBeat) {
    return null;
  }

  const nextStart = Math.max(start, anchorBeat.contentStart);
  const nextEnd = Math.min(end, anchorBeat.contentEnd);

  if (nextStart >= nextEnd) {
    return null;
  }

  return {
    beat: anchorBeat,
    end: nextEnd,
    start: nextStart,
  };
}

function getTextOffsetFromState(
  state: {
    doc: {
      textBetween: (from: number, to: number, blockSeparator?: string, leafText?: string) => string;
    };
  },
  pos: number,
) {
  return state.doc.textBetween(0, pos, "\n", "\n").length;
}

function isBoundaryDeleteBlocked(
  beatRanges: BeatRange[],
  selectionStart: number,
  selectionEnd: number,
  direction: "backward" | "forward",
) {
  if (selectionStart !== selectionEnd) {
    return false;
  }

  const anchorBeat =
    getBeatAtOffset(beatRanges, selectionStart) ??
    (direction === "backward"
      ? beatRanges.find((range) => selectionStart === range.contentStart) ?? null
      : beatRanges.find((range) => selectionStart === range.contentEnd) ?? null);

  if (!anchorBeat) {
    return false;
  }

  return direction === "backward"
    ? selectionStart <= anchorBeat.contentStart
    : selectionEnd >= anchorBeat.contentEnd;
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

function expandHighlightRect(
  rect: HighlightRect,
  verticalPaddingTop = 3,
  verticalPaddingBottom = 1,
): HighlightRect {
  return {
    ...rect,
    height: rect.height + verticalPaddingTop + verticalPaddingBottom,
    top: Math.max(0, rect.top - verticalPaddingTop),
  };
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
  beatRanges,
  className,
  comments = [],
  onBeatChange,
  onActiveCommentPositionChange,
  onCommentClick,
  onSelectionChange,
  placeholder = "Refine the paragraph without breaking the point boundary.",
  pointId,
  sectionId,
  text,
}: PolishPointEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const beatRangesRef = useRef(beatRanges);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const previousTextRef = useRef(text);
  const activeBeatIdRef = useRef<string | null>(beatRanges[0]?.beatId ?? null);
  const lastValidSelectionRef = useRef<BeatSelection | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isCorrectingSelection, setIsCorrectingSelection] = useState(false);
  const [caretBeatRects, setCaretBeatRects] = useState<HighlightRect[]>([]);
  const [hoverRects, setHoverRects] = useState<HighlightRect[]>([]);
  const [hoveredCommentId, setHoveredCommentId] = useState<string | null>(null);
  const [commentOverlays, setCommentOverlays] = useState<CommentOverlay[]>([]);
  const [draftSelectionRects, setDraftSelectionRects] = useState<HighlightRect[]>([]);
  const isPointerDownRef = useRef(false);
  const didPointerDragRef = useRef(false);
  const pointerDownPositionRef = useRef<{ x: number; y: number } | null>(null);
  const lastEmittedCommentPositionRef = useRef<string | null>(null);
  const emitActiveCommentPositionChange = useEffectEvent(
    (position: { commentId: string; overlayLeft: number; overlayTop: number } | null) => {
      onActiveCommentPositionChange?.(position);
    },
  );

  useEffect(() => {
    beatRangesRef.current = beatRanges;
  }, [beatRanges]);

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  useEffect(() => {
    previousTextRef.current = text;
    lastValidSelectionRef.current = null;
  }, [text]);

  useEffect(() => {
    if (!activeBeatIdRef.current || !beatRanges.some((range) => range.beatId === activeBeatIdRef.current)) {
      activeBeatIdRef.current = beatRanges[0]?.beatId ?? null;
    }
  }, [beatRanges]);

  const updateCaretBeatRects = (
    activeEditor: NonNullable<ReturnType<typeof useEditor>>,
    beat: BeatRange | null,
  ) => {
    const container = containerRef.current;

    if (!container || !beat) {
      setCaretBeatRects([]);
      return;
    }

    const from = getDocPosForTextOffset(activeEditor, beat.contentStart);
    const to = getDocPosForTextOffset(activeEditor, beat.contentEnd);
    setCaretBeatRects(to > from ? getRangeClientRects(activeEditor, container, from, to) : []);
  };

  const setEditorSelectionFromOffsets = (
    activeEditor: NonNullable<ReturnType<typeof useEditor>>,
    start: number,
    end: number,
  ) => {
    activeEditor.commands.setTextSelection({
      from: getDocPosForTextOffset(activeEditor, start),
      to: getDocPosForTextOffset(activeEditor, end),
    });
  };

  const publishSelection = (
    activeEditor: NonNullable<ReturnType<typeof useEditor>>,
    start: number,
    end: number,
  ) => {
    const from = getDocPosForTextOffset(activeEditor, start);
    const to = getDocPosForTextOffset(activeEditor, end);
    const rects = getRangeClientRects(activeEditor, containerRef.current, from, to);
    const { overlayLeft, overlayTop } = getOverlayPosition(rects, containerRef.current);

    setDraftSelectionRects(rects);
    onSelectionChange({
      end,
      overlayLeft,
      overlayTop,
      pointId,
      sectionId,
      start,
      text: activeEditor.state.doc.textBetween(from, to, "\n", "\n").replace(/\s+/g, " ").trim(),
    });
  };

  const restoreLastValidSelection = (activeEditor: NonNullable<ReturnType<typeof useEditor>>) => {
    const lastValidSelection = lastValidSelectionRef.current;

    if (!lastValidSelection) {
      return false;
    }

    const restoredSelection = clampSelectionToBeat(
      beatRangesRef.current,
      lastValidSelection.start,
      lastValidSelection.start,
      lastValidSelection.end,
      lastValidSelection.beat.beatId,
    );

    if (!restoredSelection) {
      lastValidSelectionRef.current = null;
      return false;
    }

    activeBeatIdRef.current = restoredSelection.beat.beatId;
    lastValidSelectionRef.current = restoredSelection;
    setIsCorrectingSelection(false);
    updateCaretBeatRects(activeEditor, restoredSelection.beat);
    publishSelection(activeEditor, restoredSelection.start, restoredSelection.end);
    setEditorSelectionFromOffsets(activeEditor, restoredSelection.start, restoredSelection.end);
    return true;
  };

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.buttons !== 0) {
        isPointerDownRef.current = true;
        didPointerDragRef.current = false;
        pointerDownPositionRef.current = {
          x: event.clientX,
          y: event.clientY,
        };
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!isPointerDownRef.current || didPointerDragRef.current) {
        return;
      }

      const origin = pointerDownPositionRef.current;

      if (!origin) {
        return;
      }

      const distance = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);

      if (distance >= 4) {
        didPointerDragRef.current = true;
      }
    };

    const handlePointerRelease = () => {
      isPointerDownRef.current = false;
      didPointerDragRef.current = false;
      pointerDownPositionRef.current = null;
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handlePointerRelease);
    window.addEventListener("pointercancel", handlePointerRelease);
    window.addEventListener("blur", handlePointerRelease);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("pointermove", handlePointerMove, true);
      window.removeEventListener("pointerup", handlePointerRelease);
      window.removeEventListener("pointercancel", handlePointerRelease);
      window.removeEventListener("blur", handlePointerRelease);
    };
  }, []);

  const editor = useEditor({
    content: textToEditorHtml(text),
    editorProps: {
      attributes: {
        class: "polish-point-editor-content font-serif text-ink",
        ...getTrackedHistoryAttributes(`polish-point:${pointId}`),
        style:
          "font-size: var(--beat-label-size); line-height: var(--editorial-copy-line-height);",
      },
      handleDOMEvents: {
        beforeinput: (view, event) => {
          const inputEvent = event as InputEvent;

          if (
            inputEvent.inputType !== "deleteContentBackward" &&
            inputEvent.inputType !== "deleteContentForward"
          ) {
            return false;
          }

          const selectionStart = getTextOffsetFromState(view.state, view.state.selection.from);
          const selectionEnd = getTextOffsetFromState(view.state, view.state.selection.to);
          const direction = inputEvent.inputType === "deleteContentBackward" ? "backward" : "forward";

          if (!isBoundaryDeleteBlocked(beatRangesRef.current, selectionStart, selectionEnd, direction)) {
            return false;
          }

          event.preventDefault();
          return true;
        },
      },
      handleKeyDown: (view, event) => {
        if (event.key === "Escape") {
          if (view.state.selection.empty) {
            return false;
          }

          event.preventDefault();
          setIsCorrectingSelection(false);
          setDraftSelectionRects([]);
          lastValidSelectionRef.current = null;
          onSelectionChange(null);
          view.dispatch(
            view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.anchor)),
          );
          return true;
        }

        if (event.key !== "Backspace" && event.key !== "Delete") {
          return false;
        }

        const selectionStart = getTextOffsetFromState(view.state, view.state.selection.from);
        const selectionEnd = getTextOffsetFromState(view.state, view.state.selection.to);
        const direction = event.key === "Backspace" ? "backward" : "forward";

        if (!isBoundaryDeleteBlocked(beatRangesRef.current, selectionStart, selectionEnd, direction)) {
          return false;
        }

        event.preventDefault();
        return true;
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
        undoRedo: false,
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    immediatelyRender: false,
    onSelectionUpdate: ({ editor: activeEditor }) => {
      const { selection } = activeEditor.state;
      const anchorOffset = getTextOffsetAtDocPos(activeEditor, selection.anchor);
      const activeBeat = getBeatAtOffset(beatRangesRef.current, anchorOffset);

      if (selection.empty) {
        if (isPointerDownRef.current && didPointerDragRef.current && restoreLastValidSelection(activeEditor)) {
          return;
        }

        if (activeBeat) {
          activeBeatIdRef.current = activeBeat.beatId;
        }

        setIsCorrectingSelection(false);
        updateCaretBeatRects(activeEditor, activeBeat);
        lastValidSelectionRef.current = null;
        onSelectionChange(null);
        return;
      }

      setHoverRects([]);

      const start = getTextOffsetAtDocPos(activeEditor, selection.from);
      const end = getTextOffsetAtDocPos(activeEditor, selection.to);
      const touchedBeats = beatRangesRef.current.filter(
        (range) => end > range.contentStart && start < range.contentEnd,
      );
      const clampedSelection = clampSelectionToBeat(
        beatRangesRef.current,
        anchorOffset,
        start,
        end,
        touchedBeats.length > 1 ? activeBeatIdRef.current : null,
      );

      if (!clampedSelection) {
        if (isPointerDownRef.current && didPointerDragRef.current && restoreLastValidSelection(activeEditor)) {
          return;
        }

        setIsCorrectingSelection(true);
        setDraftSelectionRects([]);
        lastValidSelectionRef.current = null;
        activeEditor.commands.setTextSelection({
          from: selection.anchor,
          to: selection.anchor,
        });
        onSelectionChange(null);

        return;
      }

      activeBeatIdRef.current = clampedSelection.beat.beatId;
      lastValidSelectionRef.current = clampedSelection;
      updateCaretBeatRects(activeEditor, clampedSelection.beat);

      if (clampedSelection.start !== start || clampedSelection.end !== end) {
        if (isPointerDownRef.current && didPointerDragRef.current) {
          setIsCorrectingSelection(false);
          publishSelection(activeEditor, clampedSelection.start, clampedSelection.end);
        } else {
          setIsCorrectingSelection(true);
          setDraftSelectionRects([]);
          onSelectionChange(null);
        }

        setEditorSelectionFromOffsets(activeEditor, clampedSelection.start, clampedSelection.end);
        return;
      }

      setIsCorrectingSelection(false);
      const selectedText = activeEditor.state.doc
        .textBetween(selection.from, selection.to, "\n", "\n")
        .replace(/\s+/g, " ")
        .trim();

      if (!selectedText) {
        lastValidSelectionRef.current = null;
        onSelectionChange(null);
        return;
      }

      publishSelection(activeEditor, start, end);
    },
    onUpdate: ({ editor: activeEditor }) => {
      const previousText = previousTextRef.current;
      const nextText = activeEditor.state.doc.textBetween(
        0,
        activeEditor.state.doc.content.size,
        "\n",
        "\n",
      );

      if (nextText === previousText) {
        return;
      }

      const selection = activeEditor.state.selection;
      const anchorOffset = getTextOffsetAtDocPos(activeEditor, selection.anchor);
      const activeBeat =
        beatRangesRef.current.find((range) => range.beatId === activeBeatIdRef.current) ??
        getBeatAtOffset(beatRangesRef.current, anchorOffset);

      if (!activeBeat) {
        previousTextRef.current = nextText;
        return;
      }

      activeBeatIdRef.current = activeBeat.beatId;
      const prefix = previousText.slice(0, activeBeat.contentStart);
      const suffix = previousText.slice(activeBeat.contentEnd);

      if (!nextText.startsWith(prefix) || !nextText.endsWith(suffix)) {
        activeEditor.commands.setContent(textToEditorHtml(previousText), {
          emitUpdate: false,
        });
        return;
      }

      previousTextRef.current = nextText;
      onBeatChange({
        beatId: activeBeat.beatId,
        content: nextText.slice(prefix.length, nextText.length - suffix.length),
      });
    },
    onBlur: () => {
      setIsFocused(false);
    },
    onFocus: () => {
      setIsFocused(true);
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
    if (!editor) {
      return;
    }

    const selection = editor.state.selection;

    if (!selection.empty) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const anchorOffset = getTextOffsetAtDocPos(editor, selection.anchor);
      updateCaretBeatRects(editor, getBeatAtOffset(beatRanges, anchorOffset));
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [beatRanges, editor, text]);

  useEffect(() => {
    return () => {
      onSelectionChangeRef.current(null);
    };
  }, []);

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
              highlightTone: comment.highlightTone ?? "neutral",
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
    if (!editor || !activeDraftSelection || isCorrectingSelection) {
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
  }, [activeDraftSelection, editor, isCorrectingSelection, text]);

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
      {hoverRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {hoverRects.map((rect, index) => {
            const expandedRect = expandHighlightRect(rect);

            return (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-${index}`}
              className="absolute rounded-[3px] bg-paper-3"
              style={{
                height: `${expandedRect.height}px`,
                left: `${expandedRect.left}px`,
                top: `${expandedRect.top}px`,
                width: `${expandedRect.width}px`,
              }}
            />
            );
          })}
        </div>
      ) : null}
      {(isFocused || activeDraftSelection) && caretBeatRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {caretBeatRects.map((rect, index) => {
            const expandedRect = expandHighlightRect(rect);

            return (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-caret-${index}`}
              className="absolute rounded-[4px] bg-amber-200/70"
              style={{
                height: `${expandedRect.height}px`,
                left: `${expandedRect.left}px`,
                top: `${expandedRect.top}px`,
                width: `${expandedRect.width}px`,
              }}
            />
            );
          })}
        </div>
      ) : null}
      {activeDraftSelection && !isCorrectingSelection && draftSelectionRects.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {draftSelectionRects.map((rect, index) => {
            const expandedRect = expandHighlightRect(rect);

            return (
            <div
              key={`${rect.left}-${rect.top}-${rect.width}-draft-${index}`}
              className="absolute rounded-[4px] border-b-2 border-b-orange-800 bg-orange-300/70"
              style={{
                height: `${expandedRect.height}px`,
                left: `${expandedRect.left}px`,
                top: `${expandedRect.top}px`,
                width: `${expandedRect.width}px`,
              }}
            />
            );
          })}
        </div>
      ) : null}
      {commentOverlays.length > 0 ? (
        <div className="pointer-events-none absolute inset-0">
          {commentOverlays.map((comment) =>
            comment.rects.map((rect, index) => {
              const isActive = comment.id === activeCommentId || comment.id === hoveredCommentId;
              const expandedRect = expandHighlightRect(rect);

              return (
                <div
                  key={`${comment.id}-${rect.left}-${rect.top}-${rect.width}-${index}`}
                  className={cn(
                    "absolute rounded-[4px] border-b-2 transition-colors",
                    comment.highlightTone === "green"
                      ? isActive
                        ? "border-b-green-800/85 bg-green-200/80"
                        : "border-b-green-700/75 bg-green-200/60"
                      : comment.highlightTone === "orange"
                        ? isActive
                          ? "border-b-orange-800/85 bg-orange-200/80"
                          : "border-b-orange-700/75 bg-orange-200/60"
                        : isActive
                          ? "border-b-muted/80 bg-paper-3/80"
                          : "border-b-line/90 bg-paper-3/55",
                  )}
                  style={{
                    height: `${expandedRect.height}px`,
                    left: `${expandedRect.left}px`,
                    top: `${expandedRect.top}px`,
                    width: `${expandedRect.width}px`,
                  }}
                />
              );
            }),
          )}
        </div>
      ) : null}
      <div
        onMouseLeave={() => {
          if (!isPointerDownRef.current) {
            setHoveredCommentId(null);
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
            setHoverRects([]);
            return;
          }

          setHoveredCommentId(null);
          const domSelection = window.getSelection();

          if (domSelection && !domSelection.isCollapsed) {
            setHoverRects([]);
            return;
          }

          const coordinates = editor.view.posAtCoords({
            left: event.clientX,
            top: event.clientY,
          });

          if (!coordinates) {
            setHoveredCommentId(null);
            setHoverRects([]);
            return;
          }

          const offset = getTextOffsetAtDocPos(editor, coordinates.pos);
          const activeBeat = getBeatAtOffset(beatRangesRef.current, offset);

          if (!activeBeat) {
            setHoveredCommentId(null);
            setHoverRects([]);
            return;
          }

          if (activeBeat.beatId === activeBeatIdRef.current && (isFocused || activeDraftSelection)) {
            setHoverRects([]);
            return;
          }

          const from = getDocPosForTextOffset(editor, activeBeat.contentStart);
          const to = getDocPosForTextOffset(editor, activeBeat.contentEnd);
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
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
