"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

import { mapOffsetThroughEdit } from "@/lib/domain/editor";
import {
  HISTORY_TARGET_ATTR,
  isEditableElement,
  isTrackedHistoryTarget,
  resolveHistoryTargetKey,
} from "@/lib/workspace/history-targets";
import { useWorkspaceStore } from "@/lib/workspace-store";

const CARET_NAVIGATION_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Home",
  "PageDown",
  "PageUp",
]);

type PendingCaretRestore =
  | {
      mode: "absolute";
      end: number;
      start: number;
      target: { kind: "history-target"; value: string };
    }
  | {
      mode: "text-control";
      absolute?: false;
      direction: "backward" | "forward" | "none";
      end: number;
      start: number;
      target: { kind: "history-target"; value: string };
      text: string;
    }
  | {
      mode: "contenteditable";
      absolute?: false;
      end: number;
      start: number;
      target: { kind: "history-target"; value: string };
      text: string;
    };

type UseWorkspaceHistoryControllerArgs = {
  editorCanvasRef: RefObject<HTMLElement | null>;
  editorScrollAreaRef: RefObject<HTMLElement | null>;
  onHistoryAction?: (direction: "redo" | "undo") => void;
  redo: () => boolean;
  resetHistoryMerge: () => void;
  restoreKey: unknown;
  undo: () => boolean;
};

function shouldHandleWorkspaceHistoryShortcut(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return true;
  }

  if (!isEditableElement(target)) {
    return true;
  }

  return isTrackedHistoryTarget(target);
}

function resolveCaretRestoreTarget(target: HTMLElement) {
  const historyTarget = resolveHistoryTargetKey(target);

  if (!historyTarget) {
    return null;
  }

  return {
    kind: "history-target" as const,
    value: historyTarget,
  };
}

function findCaretRestoreElement(container: HTMLElement | null, target: { kind: "history-target"; value: string }) {
  if (!container) {
    return null;
  }

  return (
    Array.from(container.querySelectorAll<HTMLElement>(`[${HISTORY_TARGET_ATTR}]`)).find(
      (element) => element.dataset.historyTarget === target.value,
    ) ?? null
  );
}

function getContentEditableSelectionOffsets(element: HTMLElement) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);

  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return null;
  }

  const prefixRange = document.createRange();
  prefixRange.selectNodeContents(element);
  prefixRange.setEnd(range.startContainer, range.startOffset);

  const fullRange = document.createRange();
  fullRange.selectNodeContents(element);
  fullRange.setEnd(range.endContainer, range.endOffset);

  return {
    end: fullRange.toString().length,
    start: prefixRange.toString().length,
  };
}

function resolveTextNodeOffset(
  root: Node,
  offset: number,
): {
  node: Node;
  offset: number;
} {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let currentNode = walker.nextNode();
  let remaining = Math.max(0, offset);

  while (currentNode) {
    const textLength = currentNode.textContent?.length ?? 0;

    if (remaining <= textLength) {
      return {
        node: currentNode,
        offset: remaining,
      };
    }

    remaining -= textLength;
    currentNode = walker.nextNode();
  }

  return {
    node: root,
    offset: root.childNodes.length,
  };
}

function restoreContentEditableSelection(element: HTMLElement, start: number, end: number) {
  const selection = window.getSelection();

  if (!selection) {
    return;
  }

  const startPosition = resolveTextNodeOffset(element, start);
  const endPosition = resolveTextNodeOffset(element, end);
  const range = document.createRange();

  range.setStart(startPosition.node, startPosition.offset);
  range.setEnd(endPosition.node, endPosition.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}

export function useWorkspaceHistoryController({
  editorCanvasRef,
  editorScrollAreaRef,
  onHistoryAction,
  redo,
  resetHistoryMerge,
  restoreKey,
  undo,
}: UseWorkspaceHistoryControllerArgs) {
  const activeHistoryTargetRef = useRef<string | null>(null);
  const pendingCaretRestoreRef = useRef<PendingCaretRestore | null>(null);
  const [caretRestoreVersion, setCaretRestoreVersion] = useState(0);
  const setActiveHistoryTarget = useWorkspaceStore((state) => state.setActiveHistoryTarget);

  const capturePendingCaretRestore = useCallback(() => {
    const activeElement = document.activeElement;

    if (!(activeElement instanceof HTMLElement)) {
      pendingCaretRestoreRef.current = null;
      return;
    }

    const target = resolveCaretRestoreTarget(activeElement);

    if (!target) {
      pendingCaretRestoreRef.current = null;
      return;
    }

    if (activeElement instanceof HTMLTextAreaElement || activeElement instanceof HTMLInputElement) {
      pendingCaretRestoreRef.current = {
        direction: activeElement.selectionDirection ?? "none",
        end: activeElement.selectionEnd ?? activeElement.selectionStart ?? 0,
        mode: "text-control",
        start: activeElement.selectionStart ?? 0,
        target,
        text: activeElement.value,
      };
      return;
    }

    if (!activeElement.isContentEditable) {
      pendingCaretRestoreRef.current = null;
      return;
    }

    const offsets = getContentEditableSelectionOffsets(activeElement);

    if (!offsets) {
      pendingCaretRestoreRef.current = null;
      return;
    }

    pendingCaretRestoreRef.current = {
      end: offsets.end,
      mode: "contenteditable",
      start: offsets.start,
      target,
      text: activeElement.textContent ?? "",
    };
  }, []);

  const runWorkspaceHistoryAction = useCallback((direction: "redo" | "undo") => {
    capturePendingCaretRestore();
    const handled = direction === "undo" ? undo() : redo();

    if (!handled) {
      pendingCaretRestoreRef.current = null;
      return false;
    }

    const historySelection = useWorkspaceStore.getState().takePendingHistorySelection();

    if (historySelection) {
      pendingCaretRestoreRef.current = {
        end: historySelection.end,
        mode: "absolute",
        start: historySelection.start,
        target: {
          kind: "history-target",
          value: historySelection.target,
        },
      };
    }

    setCaretRestoreVersion((value) => value + 1);
    return true;
  }, [capturePendingCaretRestore, redo, undo]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || !(event.metaKey || event.ctrlKey)) {
        return;
      }

      const normalizedKey = event.key.toLowerCase();
      const isUndo = normalizedKey === "z" && !event.shiftKey;
      const isRedo = (normalizedKey === "z" && event.shiftKey) || normalizedKey === "y";

      if (!isUndo && !isRedo) {
        return;
      }

      if (!shouldHandleWorkspaceHistoryShortcut(event.target)) {
        return;
      }

      const handled = runWorkspaceHistoryAction(isUndo ? "undo" : "redo");
      event.preventDefault();

      if (!handled) {
        return;
      }

      onHistoryAction?.(isUndo ? "undo" : "redo");
    };

    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onHistoryAction, runWorkspaceHistoryAction]);

  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const nextTargetKey = resolveHistoryTargetKey(event.target);

      if (!nextTargetKey) {
        return;
      }

      if (activeHistoryTargetRef.current !== nextTargetKey) {
        resetHistoryMerge();
        activeHistoryTargetRef.current = nextTargetKey;
        setActiveHistoryTarget(nextTargetKey);
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      const currentTargetKey = resolveHistoryTargetKey(event.target);

      if (!currentTargetKey) {
        return;
      }

      const relatedTargetKey = resolveHistoryTargetKey(event.relatedTarget);

      if (relatedTargetKey === currentTargetKey) {
        return;
      }

      resetHistoryMerge();

      if (activeHistoryTargetRef.current === currentTargetKey) {
        activeHistoryTargetRef.current = null;
        setActiveHistoryTarget(null);
      }
    };

    window.addEventListener("focusin", handleFocusIn, true);
    window.addEventListener("focusout", handleFocusOut, true);

    return () => {
      window.removeEventListener("focusin", handleFocusIn, true);
      window.removeEventListener("focusout", handleFocusOut, true);
    };
  }, [resetHistoryMerge, setActiveHistoryTarget]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !isTrackedHistoryTarget(event.target)) {
        return;
      }

      resetHistoryMerge();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!CARET_NAVIGATION_KEYS.has(event.key) || !isTrackedHistoryTarget(event.target)) {
        return;
      }

      resetHistoryMerge();
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [resetHistoryMerge]);

  useLayoutEffect(() => {
    const pendingCaretRestore = pendingCaretRestoreRef.current;

    if (!pendingCaretRestore) {
      return;
    }

    const target = findCaretRestoreElement(
      editorScrollAreaRef.current ?? editorCanvasRef.current,
      pendingCaretRestore.target,
    );

    if (!target) {
      pendingCaretRestoreRef.current = null;
      return;
    }

    target.focus({ preventScroll: true });

    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      const maxLength = target.value.length;
      const start = pendingCaretRestore.mode === "absolute"
        ? Math.min(pendingCaretRestore.start, maxLength)
        : Math.min(
            mapOffsetThroughEdit(pendingCaretRestore.text, target.value, pendingCaretRestore.start),
            maxLength,
          );
      const end = pendingCaretRestore.mode === "absolute"
        ? Math.min(pendingCaretRestore.end, maxLength)
        : Math.min(
            mapOffsetThroughEdit(pendingCaretRestore.text, target.value, pendingCaretRestore.end),
            maxLength,
          );
      target.setSelectionRange(
        start,
        end,
        pendingCaretRestore.mode === "text-control" ? pendingCaretRestore.direction : "none",
      );
      pendingCaretRestoreRef.current = null;
      return;
    }

    if (target.isContentEditable) {
      const nextText = target.textContent ?? "";
      const textLength = nextText.length;
      restoreContentEditableSelection(
        target,
        pendingCaretRestore.mode === "absolute"
          ? Math.min(pendingCaretRestore.start, textLength)
          : Math.min(
              mapOffsetThroughEdit(pendingCaretRestore.text, nextText, pendingCaretRestore.start),
              textLength,
            ),
        pendingCaretRestore.mode === "absolute"
          ? Math.min(pendingCaretRestore.end, textLength)
          : Math.min(
              mapOffsetThroughEdit(pendingCaretRestore.text, nextText, pendingCaretRestore.end),
              textLength,
            ),
      );
    }

    pendingCaretRestoreRef.current = null;
  }, [caretRestoreVersion, editorCanvasRef, editorScrollAreaRef, restoreKey]);

  return {
    runWorkspaceHistoryAction,
  };
}
