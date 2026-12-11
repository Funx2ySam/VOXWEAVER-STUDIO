import { AppError } from "./errors.js";

export const AI_JSON_PARSE_ERROR = "Failed to parse AI JSON output";

export function parseAiJsonContent(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new AppError("AI returned empty content", 500);
  }

  const candidates: string[] = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    candidates.push(trimmed.slice(start, end + 1));
  }

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch (error) {
      lastError = error;
    }
  }

  throw new AppError(AI_JSON_PARSE_ERROR, 500, {
    preview: trimmed.slice(0, 500),
    cause: lastError instanceof Error ? lastError.message : String(lastError),
  });
}

export const parseDeepseekJsonContent = parseAiJsonContent;
