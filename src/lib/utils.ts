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

  const sentenceCased = normalized
    .split(" ")
    .map((token, index) => normalizeLabelToken(token, index === 0))
    .join(" ");

  return sentenceCased.replace(
    /^([^\p{L}]*)((?:\p{L}))/u,
    (_, prefix: string, initial: string) => `${prefix}${initial.toUpperCase()}`,
  );
}

function normalizeLabelToken(token: string, isFirstToken: boolean) {
  const match = token.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}'’-]+)(.*)$/u);

  if (!match) {
    return token;
  }

  const [, leading, core, trailing] = match;
  const normalizedCore = normalizeLabelCore(core, isFirstToken);

  return `${leading}${normalizedCore}${trailing}`;
}

function normalizeLabelCore(core: string, isFirstToken: boolean) {
  if (!/[\p{L}]/u.test(core)) {
    return core;
  }

  if (/^[A-Z]{2,4}$/.test(core) || /[a-z].*[A-Z]|[A-Z].*[a-z].*[A-Z]/.test(core)) {
    return core;
  }

  if (/^[A-Z][a-z]+(?:[-'][A-Z][a-z]+)*$/u.test(core)) {
    const lower = core.toLowerCase();
    return isFirstToken ? lower.replace(/^\p{L}/u, (char) => char.toUpperCase()) : lower;
  }

  if (/^[A-Z]+$/u.test(core) && core.length > 4) {
    const lower = core.toLowerCase();
    return isFirstToken ? lower.replace(/^\p{L}/u, (char) => char.toUpperCase()) : lower;
  }

  return isFirstToken
    ? core.replace(/^\p{L}/u, (char) => char.toUpperCase())
    : core;
}

const terminalPunctuationPattern = /[.!?…]["')\]}»”’]*$/u;

export function ensureClosingPunctuation(value: string) {
  const trimmed = value.trim();

  if (!trimmed || terminalPunctuationPattern.test(trimmed)) {
    return trimmed;
  }

  return `${trimmed}.`;
}
