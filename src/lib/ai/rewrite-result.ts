import type { RewriteInput, RewriteResult } from "@/lib/ai/schemas";
import { rewriteResultSchema } from "@/lib/ai/schemas";

function normalizeOptionText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function extractRawOptions(raw: unknown) {
  if (Array.isArray(raw)) {
    return raw;
  }

  if (!raw || typeof raw !== "object") {
    throw new Error("Rewrite output must be a JSON object or array.");
  }

  const container = raw as {
    options?: unknown;
    rewrites?: unknown;
    suggestions?: unknown;
  };
  const candidate = container.options ?? container.rewrites ?? container.suggestions;

  if (!Array.isArray(candidate)) {
    throw new Error("Rewrite output must include an options array.");
  }

  return candidate;
}

function extractOptionContent(value: unknown) {
  if (typeof value === "string") {
    return value;
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "";
  }

  const candidate = value as {
    content?: unknown;
    rewrite?: unknown;
    suggestion?: unknown;
    text?: unknown;
  };

  if (typeof candidate.content === "string") {
    return candidate.content;
  }

  if (typeof candidate.text === "string") {
    return candidate.text;
  }

  if (typeof candidate.rewrite === "string") {
    return candidate.rewrite;
  }

  if (typeof candidate.suggestion === "string") {
    return candidate.suggestion;
  }

  return "";
}

export function parseRewriteResult(raw: unknown, input: RewriteInput) {
  const rawOptions = extractRawOptions(raw);
  const seen = new Set<string>();
  const options = rawOptions.flatMap((rawOption) => {
    const content = normalizeOptionText(extractOptionContent(rawOption));

    if (!content || seen.has(content)) {
      return [];
    }

    seen.add(content);
    return [{ content }];
  });

  if (rawOptions.length > 0 && options.length === 0) {
    throw new Error("Rewrite output did not include any usable suggestions.");
  }

  return rewriteResultSchema.parse({
    options: options.slice(0, input.optionCount),
  });
}
