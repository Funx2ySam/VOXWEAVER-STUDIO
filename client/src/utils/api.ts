import { buildAudioDownloadName } from "@voxweaver/shared";

const API_BASE = "/api";

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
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