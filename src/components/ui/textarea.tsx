import * as React from "react";

import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { autosize?: boolean }
>(({ autosize = false, className, onInput, rows, style, value, ...props }, ref) => {
  const innerRef = React.useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = React.useCallback(() => {
    if (!autosize || !innerRef.current) {
      return;
    }

    innerRef.current.style.height = "0px";
    innerRef.current.style.height = `${innerRef.current.scrollHeight}px`;
  }, [autosize]);

  React.useEffect(() => {
    syncHeight();
  }, [className, rows, style, syncHeight, value]);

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
