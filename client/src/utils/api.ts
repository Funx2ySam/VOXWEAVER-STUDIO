const API_BASE = "/api";

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status})`);
  }
  return data as T;
}

export function downloadUrl(id: string, filename?: string): string {
  return filename ? `${API_BASE}/download/${id}/${filename}` : `${API_BASE}/download/${id}`;
}