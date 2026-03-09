import { clsx, type ClassValue } from "clsx";
import { nanoid } from "nanoid";
import { twMerge } from "tailwind-merge";

const timestampFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  month: "short",
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function createId(prefix: string) {
  return `${prefix}_${nanoid(10)}`;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8",
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function formatTimestamp(value: string) {
  return timestampFormatter.format(new Date(value));
}

export function normalizeLabelText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return "";
  }

  return normalized.replace(
    /^([^\p{L}]*)((?:\p{L}))/u,
    (_, prefix: string, initial: string) => `${prefix}${initial.toUpperCase()}`,
  );
}

const terminalPunctuationPattern = /[.!?…]["')\]}»”’]*$/u;

export function ensureClosingPunctuation(value: string) {
  const trimmed = value.trimEnd();

  if (!trimmed || terminalPunctuationPattern.test(trimmed)) {
    return value;
  }

  return `${trimmed}.`;
}
