export function formatRoleStylePrefix(style?: string): string {
  if (!style?.trim()) return "";
  const trimmed = style.trim();
  const bracketMatch = trimmed.match(/^\[([^\]]+)\]/);
  if (bracketMatch) return `[${bracketMatch[1].trim()}]`;
  const normalized = trimmed.replace(/\s*,\s*/g, ", ");
  return `[${normalized}]`;
}

export function applyRoleStyleToTts(text: string, style?: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  if (/^\[[^\]]+\]/.test(trimmed)) return trimmed;
  const prefix = formatRoleStylePrefix(style);
  if (!prefix) return trimmed;
  return `${prefix}${trimmed}`;
}

export function stripRoleStylePrefix(text: string): string {
  return text.replace(/^\[[^\]]+\]\s*/, "").trim();
}