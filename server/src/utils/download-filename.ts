import path from "node:path";

export function resolveDownloadFilename(
  requestedName: string | undefined,
  fallback: string
): string {
  if (!requestedName?.trim()) return fallback;
  const base = path.basename(requestedName.trim()).replace(/[\\/:*?"<>|]/g, "_");
  return base || fallback;
}