import * as React from "react";

import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      className={cn(
        "min-h-28 w-full resize-y bg-transparent px-3 py-2 text-[15px] leading-7 text-ink outline-none transition placeholder:text-muted",
        className,
      )}
      {...props}
    />
  );
});

Textarea.displayName = "Textarea";
