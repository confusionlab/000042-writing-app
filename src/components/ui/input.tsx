import * as React from "react";

import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          "h-10 w-full border border-line bg-paper px-3 text-[15px] text-ink outline-none transition placeholder:text-muted focus:border-ink",
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = "Input";
