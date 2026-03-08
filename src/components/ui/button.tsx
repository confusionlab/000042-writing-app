import * as React from "react";

import { cn } from "@/lib/utils";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "ghost" | "ink" | "line" | "soft";
};

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  ghost:
    "border-transparent bg-transparent text-ink transition hover:border-line hover:bg-paper-2",
  ink: "border-ink bg-ink text-paper transition hover:bg-slate-700",
  line: "border-line bg-paper text-ink transition hover:bg-paper-2",
  soft: "border-line bg-paper-2 text-ink transition hover:bg-paper-3",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "line", ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex h-10 items-center justify-center border px-3 text-[13px] font-medium uppercase tracking-[0.18em]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          variantClasses[variant],
          className,
        )}
        {...props}
      />
    );
  },
);

Button.displayName = "Button";
