import * as React from "react";

import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { autosize?: boolean }
>(({ autosize = false, className, onInput, rows, style, value, ...props }, ref) => {
  const innerRef = React.useRef<HTMLTextAreaElement | null>(null);
  const animationFrameRef = React.useRef<number | null>(null);
  const observedWidthRef = React.useRef<number | null>(null);

  const syncHeight = React.useCallback(() => {
    if (!autosize || !innerRef.current) {
      return;
    }

    innerRef.current.style.height = "0px";
    innerRef.current.style.height = `${innerRef.current.scrollHeight}px`;
  }, [autosize]);

  const scheduleSyncHeight = React.useCallback(() => {
    if (!autosize) {
      return;
    }

    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      syncHeight();
    });
  }, [autosize, syncHeight]);

  React.useLayoutEffect(() => {
    syncHeight();

    if (!autosize) {
      return;
    }

    const animationFrame = requestAnimationFrame(() => {
      if (animationFrameRef.current === animationFrame) {
        animationFrameRef.current = null;
      }

      syncHeight();
    });

    animationFrameRef.current = animationFrame;

    return () => {
      cancelAnimationFrame(animationFrame);

      if (animationFrameRef.current === animationFrame) {
        animationFrameRef.current = null;
      }
    };
  }, [autosize, className, rows, style, syncHeight, value]);

  React.useEffect(() => {
    if (!autosize || !innerRef.current) {
      return;
    }

    const textarea = innerRef.current;
    const fontSet = document.fonts;
    const handleLayoutChange = () => {
      scheduleSyncHeight();
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            const width = Math.round(entries[0]?.contentRect.width ?? textarea.getBoundingClientRect().width);

            if (observedWidthRef.current === width) {
              return;
            }

            observedWidthRef.current = width;
            scheduleSyncHeight();
          });

    observedWidthRef.current = Math.round(textarea.getBoundingClientRect().width);
    resizeObserver?.observe(textarea);
    void fontSet.ready.then(handleLayoutChange);
    fontSet.addEventListener?.("loadingdone", handleLayoutChange);
    window.addEventListener("load", handleLayoutChange);

    return () => {
      resizeObserver?.disconnect();
      fontSet.removeEventListener?.("loadingdone", handleLayoutChange);
      window.removeEventListener("load", handleLayoutChange);
    };
  }, [autosize, scheduleSyncHeight]);

  React.useEffect(
    () => () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    },
    [],
  );

  return (
    <textarea
      ref={(node) => {
        innerRef.current = node;

        if (typeof ref === "function") {
          ref(node);
          return;
        }

        if (ref) {
          ref.current = node;
        }
      }}
      className={cn(
        autosize
          ? "block min-h-0 w-full resize-none overflow-hidden bg-transparent px-3 py-2 text-[15px] leading-7 text-ink outline-none transition placeholder:text-[var(--placeholder)]"
          : "block min-h-28 w-full resize-y bg-transparent px-3 py-2 text-[15px] leading-7 text-ink outline-none transition placeholder:text-[var(--placeholder)]",
        className,
      )}
      onInput={(event) => {
        syncHeight();
        onInput?.(event);
      }}
      rows={autosize ? (rows ?? 1) : rows}
      style={style}
      value={value}
      {...props}
    />
  );
});

Textarea.displayName = "Textarea";
