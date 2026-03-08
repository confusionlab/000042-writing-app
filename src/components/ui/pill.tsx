import { cn } from "@/lib/utils";

type PillProps = {
  children: React.ReactNode;
  className?: string;
  tone?: "muted" | "rose" | "sage" | "sky";
};

const toneClasses: Record<NonNullable<PillProps["tone"]>, string> = {
  muted: "border-line bg-paper-2 text-muted",
  rose: "border-rose-line bg-rose-soft text-ink",
  sage: "border-sage-line bg-sage-soft text-ink",
  sky: "border-sky-line bg-sky-soft text-ink",
};

export function Pill({ children, className, tone = "muted" }: PillProps) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center border px-2 text-[11px] font-medium uppercase tracking-[0.16em]",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
