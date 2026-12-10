import { buildAudioDownloadName } from "@voxweaver/shared";

const API_BASE = "/api";

function formatErrorDetails(details: unknown): string {
  if (!details) return "";
  if (typeof details === "string") return details.slice(0, 200);
  if (typeof details === "object") {
    const record = details as { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
    const parts: string[] = [];
    if (Array.isArray(record.formErrors) && record.formErrors.length) {
      parts.push(...record.formErrors);
    }
    if (record.fieldErrors && typeof record.fieldErrors === "object") {
      for (const [field, msgs] of Object.entries(record.fieldErrors)) {
        if (Array.isArray(msgs) && msgs.length) {
          parts.push(`${field}: ${msgs.join(", ")}`);
        }
      }
    }
    if (parts.length) return parts.join("; ").slice(0, 200);
  }
  return "";
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const base = typeof data.error === "string" ? data.error : `Request failed (${response.status})`;
    const extra = formatErrorDetails(data.details);
    throw new Error(extra ? `${base}: ${extra}` : base);
  }
  return data as T;
}

function extFromPath(filePath?: string, fallback = "mp3"): string {
  const match = filePath?.match(/\.([a-z0-9]+)$/i);
  return match?.[1]?.toLowerCase() ?? fallback;
}

export function downloadUrl(id: string, filename?: string): string {
  return filename ? `${API_BASE}/download/${id}/${filename}` : `${API_BASE}/download/${id}`;
}

export function audioDownloadUrl(
  id: string,
  text: string,
  filePath?: string,
  ext = "mp3"
): string {
  const resolvedExt = filePath ? extFromPath(filePath, ext) : ext;
  const name = buildAudioDownloadName(text, resolvedExt);
  const base = downloadUrl(id, filePath);
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}name=${encodeURIComponent(name)}`;
}