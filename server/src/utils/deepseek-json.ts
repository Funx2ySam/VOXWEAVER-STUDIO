import { AppError } from "./errors.js";

function tryParseJson(text: string): unknown {
  return JSON.parse(text);
}

export function parseDeepseekJsonContent(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new AppError("DeepSeek returned empty content", 500);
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
      return tryParseJson(candidate);
    } catch (error) {
      lastError = error;
    }
  }

  throw new AppError("Failed to parse DeepSeek JSON output", 500, {
    preview: trimmed.slice(0, 500),
    cause: lastError instanceof Error ? lastError.message : String(lastError),
  });
}