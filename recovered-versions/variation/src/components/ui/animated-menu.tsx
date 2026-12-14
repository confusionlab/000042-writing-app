"use client";

import { type MouseEventHandler, type ReactNode, useEffect, useState } from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

const MENU_ANIMATION_MS = 200;

function useAnimatedMenuPresence(open: boolean) {
  const [shouldRender, setShouldRender] = useState(open);
  const [phase, setPhase] = useState<"open" | "closed">(open ? "open" : "closed");

  useEffect(() => {
    let firstFrame: number | null = null;
    let secondFrame: number | null = null;
    let timeout: number | null = null;

    if (open) {
      firstFrame = window.requestAnimationFrame(() => {
        setShouldRender(true);
        setPhase("closed");
        secondFrame = window.requestAnimationFrame(() => {
          setPhase("open");
        });
      });
    } else if (shouldRender) {
      firstFrame = window.requestAnimationFrame(() => {
        setPhase("closed");
      });
      timeout = window.setTimeout(() => {
        setShouldRender(false);
      }, MENU_ANIMATION_MS);
    }

    return () => {
      if (firstFrame !== null) {
        window.cancelAnimationFrame(firstFrame);
      }

      if (secondFrame !== null) {
        window.cancelAnimationFrame(secondFrame);
      }

      if (timeout !== null) {
        window.clearTimeout(timeout);
      }
    };
  }, [open, shouldRender]);

  return {
    phase,
    shouldRender,
  };
}

type AnimatedMenuProps = {
  children: ReactNode;
  className?: string;
  open: boolean;
  origin?: "right-center" | "top-left" | "top-right";
};

export function AnimatedMenu({
  children,
  className,
  open,
  origin = "top-right",
}: AnimatedMenuProps) {
  const { phase, shouldRender } = useAnimatedMenuPresence(open);

  if (!shouldRender) {
    return null;
  }

  return (
    <div
      className={cn(
        "border border-line bg-paper shadow-[0_12px_40px_rgba(15,23,42,0.08)] transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        phase === "open" ? "scale-100 opacity-100" : "scale-[0.985] opacity-0",
        origin === "right-center"
          ? "origin-right"
          : origin === "top-left"
            ? "origin-top-left"
            : "origin-top-right",
        phase === "closed" && "pointer-events-none",
        className,
      )}
      data-state={phase}
    >
      {children}
    </div>
  );
}

type MenuItemButtonProps = {
  children: ReactNode;
  className?: string;
  destructive?: boolean;
  disabled?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
  selected?: boolean;
  shortcut?: string;
  title?: string;
};

export function MenuItemButton({
  children,
  className,
  destructive = false,
  disabled = false,
  onClick,
  selected = false,
  shortcut,
  title,
}: MenuItemButtonProps) {
  return (
    <button
      className={cn(
        "flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[11px] text-ink transition hover:bg-paper-3",
        disabled ? "cursor-not-allowed text-muted/60" : destructive ? "text-ink" : "text-ink",
        className,
      )}
      disabled={disabled}
      onClick={onClick}
      title={title}
      type="button"
    >
      <span>{children}</span>
      {selected ? <Check className="size-3 shrink-0 text-ink" /> : null}
      {!selected && shortcut ? <span className="shrink-0 text-[10px] text-muted/70">{shortcut}</span> : null}
    </button>
  );
}
