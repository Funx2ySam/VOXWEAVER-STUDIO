import { stripRoleStylePrefix } from "./role-style.js";

export function truncateTextLabel(text: string, maxChars = 20): string {
  const cleaned = stripRoleStylePrefix(text)
    .replace(/[\s\u3000，。！？、；：""''（）【】《》…—·,.!?;:'"()\[\]-]/g, "")
    .trim();
  const chars = [...cleaned];
  return chars.slice(0, maxChars).join("") || "audio";
}

export function formatDownloadTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("") + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function buildAudioDownloadName(text: string, ext = "mp3", date = new Date()): string {
  const label = truncateTextLabel(text, 20).replace(/[\\/:*?"<>|]/g, "_");
  const safeExt = ext.replace(/^\./, "").toLowerCase() || "mp3";
  return `${formatDownloadTimestamp(date)}-${label}.${safeExt}`;
}