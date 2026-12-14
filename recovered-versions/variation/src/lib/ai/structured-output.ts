import { ZodError } from "zod";

export const STRUCTURED_OUTPUT_MAX_ATTEMPTS = 3;

export function formatStructuredOutputError(error: unknown) {
  if (error instanceof ZodError) {
    const issueLines = error.issues.slice(0, 12).map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "root";
      return `- ${path}: ${issue.message}`;
    });

    if (error.issues.length > issueLines.length) {
      issueLines.push(`- ...and ${error.issues.length - issueLines.length} more issues`);
    }

    return issueLines.join("\n");
  }

  if (error instanceof SyntaxError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Unknown structured output error.";
}

export function buildStructuredOutputRetryMessage(error: unknown, attempt: number) {
  return [
    "Your previous response did not satisfy the required JSON schema.",
    `This was attempt ${attempt} of ${STRUCTURED_OUTPUT_MAX_ATTEMPTS}.`,
    "Rewrite the full response so it is valid and keep the content intent the same.",
    "Validation issues:",
    formatStructuredOutputError(error),
    "Return valid JSON only.",
  ].join("\n");
}
