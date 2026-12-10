export class AppError extends Error {
  constructor(
    message: string,
    public statusCode = 500,
    public details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function mapFishError(status: number, body: string): AppError {
  const messages: Record<number, string> = {
    400: "Fish API parameter error",
    401: "Fish API key is invalid or missing",
    402: "Fish API billing or quota issue",
    422: "Fish API validation error",
    429: "Fish API rate limit exceeded",
  };
  return new AppError(messages[status] ?? `Fish API error (${status})`, status, body);
}

export function mapDeepSeekError(error: unknown): AppError {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
  const message = error instanceof Error ? error.message : String(error);

  if (status === 401) return new AppError("DeepSeek API key is invalid or missing", 401);
  if (status === 429) return new AppError("DeepSeek rate limit exceeded", 429, message);
  if (status === 400 || status === 404) {
    if (/\bmodel\b/i.test(message)) {
      return new AppError("DeepSeek model not available", 400, message);
    }
    return new AppError(`DeepSeek parameter error: ${message}`, 400, message);
  }
  if (/\b401\b/.test(message) || /unauthorized|invalid.*api.?key/i.test(message)) {
    return new AppError("DeepSeek API key is invalid or missing", 401);
  }
  if (/\brate\s*limit\b|\b429\b|too many requests/i.test(message)) {
    return new AppError("DeepSeek rate limit exceeded", 429, message);
  }
  if (/\bmodel\b.*(not found|does not exist|unavailable|not supported)/i.test(message)) {
    return new AppError("DeepSeek model not available", 400, message);
  }
  return new AppError(`DeepSeek error: ${message}`, 500);
}