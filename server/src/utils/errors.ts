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
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("401")) return new AppError("DeepSeek API key is invalid or missing", 401);
  if (message.includes("model")) return new AppError("DeepSeek model not available", 400, message);
  if (message.includes("rate")) return new AppError("DeepSeek rate limit exceeded", 429);
  return new AppError(`DeepSeek error: ${message}`, 500);
}