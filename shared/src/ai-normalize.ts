import type { AiOptimizedProject, AiOptimizeMode, AiRole, AiSegment } from "./types.js";
import { aiOptimizedProjectSchema } from "./schemas.js";

const PROJECT_MODES = [
  "single_voice",
  "multi_role",
  "narration",
  "dialogue",
  "mixed",
] as const;

type ProjectMode = (typeof PROJECT_MODES)[number];

const PROJECT_MODE_ALIASES: Record<string, ProjectMode> = {
  general: "single_voice",
  default: "single_voice",
  single: "single_voice",
  multi: "multi_role",
  story: "narration",
  audiobook: "narration",
  drama: "dialogue",
};

const ROLE_TYPES = ["narrator", "character", "aside", "system", "unknown"] as const;
type RoleType = (typeof ROLE_TYPES)[number];

const SEGMENT_TYPES = [
  "narration",
  "dialogue",
  "aside",
  "sound_effect",
  "pause",
] as const;
type SegmentType = (typeof SEGMENT_TYPES)[number];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.round(value));
}

function asPositiveInt(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : fallback;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function extractEmotionTags(ttsText: string): string[] {
  const matches = ttsText.match(/\[[^\]]+\]/g);
  return matches ? matches.map((tag) => tag.slice(1, -1).trim()).filter(Boolean) : [];
}

function normalizeProjectMode(
  rawMode: unknown,
  optimizeMode?: AiOptimizeMode
): ProjectMode {
  const mode = asString(rawMode).toLowerCase();
  if (PROJECT_MODES.includes(mode as ProjectMode)) {
    return mode as ProjectMode;
  }
  if (mode in PROJECT_MODE_ALIASES) {
    return PROJECT_MODE_ALIASES[mode];
  }
  if (optimizeMode === "multi_role") return "multi_role";
  if (optimizeMode === "narration") return "narration";
  if (optimizeMode === "expressive") return "single_voice";
  return "single_voice";
}

function normalizeRoleType(raw: Record<string, unknown>, roleId: string): RoleType {
  const roleType = asString(raw.role_type).toLowerCase();
  if (ROLE_TYPES.includes(roleType as RoleType)) {
    return roleType as RoleType;
  }
  if (roleId === "narrator" || asString(raw.role_name, asString(raw.name)).toLowerCase() === "narrator") {
    return "narrator";
  }
  return "character";
}

function normalizeSegmentType(raw: Record<string, unknown>): SegmentType {
  const segmentType = asString(raw.segment_type).toLowerCase();
  if (SEGMENT_TYPES.includes(segmentType as SegmentType)) {
    return segmentType as SegmentType;
  }
  if (asString(raw.speaker)) return "dialogue";
  return "narration";
}

function normalizeRoles(rawRoles: unknown): AiRole[] {
  const rolesInput = Array.isArray(rawRoles) ? rawRoles : [];
  const roles: AiRole[] = [];
  for (const [index, item] of rolesInput.entries()) {
    const raw = asRecord(item);
    if (!raw) continue;
    const role_id = asString(raw.role_id, `role_${String(index + 1).padStart(3, "0")}`);
    const role_name = asString(raw.role_name, asString(raw.name, role_id));
    const role: AiRole = {
      role_id,
      role_name,
      role_type: normalizeRoleType(raw, role_id),
    };
    const description = asString(raw.description, asString(raw.voice_description));
    if (description) role.description = description;
    const voiceStyle = asString(raw.suggested_voice_style, asString(raw.voice_style));
    if (voiceStyle) role.suggested_voice_style = voiceStyle;
    const emotionRange = asStringArray(raw.suggested_emotion_range);
    if (emotionRange.length) role.suggested_emotion_range = emotionRange;
    roles.push(role);
  }

  if (roles.length > 0) return roles;

  return [
    {
      role_id: "narrator",
      role_name: "Narrator",
      role_type: "narrator",
      description: "Default narrator",
      suggested_voice_style: "neutral",
    },
  ];
}

function normalizeSegments(rawSegments: unknown, roles: AiRole[]): AiSegment[] {
  const segmentsInput = Array.isArray(rawSegments) ? rawSegments : [];
  const segments: AiSegment[] = [];
  for (const [index, item] of segmentsInput.entries()) {
    const raw = asRecord(item);
    if (!raw) continue;

    const fallbackText = asString(
      raw.text,
      asString(raw.tts_text, asString(raw.optimized_text, asString(raw.original_text)))
    );
    if (!fallbackText.trim()) continue;

    const role_id = asString(raw.role_id, roles[0]?.role_id ?? "narrator");
    let role = roles.find((entry) => entry.role_id === role_id);
    const role_name = asString(raw.role_name, asString(raw.speaker, role?.role_name ?? role_id));
    if (!role) {
      role = {
        role_id,
        role_name,
        role_type: role_id === "narrator" ? "narrator" : "character",
      };
      roles.push(role);
    }
    const tts_text = asString(raw.tts_text, fallbackText);
    const original_text = asString(raw.original_text, fallbackText);
    const optimized_text = asString(raw.optimized_text, tts_text || original_text);
    const emotionTags = asStringArray(raw.emotion_tags);
    const segment: AiSegment = {
      segment_id: asString(raw.segment_id, `seg_${String(index + 1).padStart(3, "0")}`),
      order: asPositiveInt(raw.order, index + 1),
      role_id,
      role_name,
      segment_type: normalizeSegmentType(raw),
      original_text,
      optimized_text,
      tts_text,
      emotion_tags: emotionTags.length ? emotionTags : extractEmotionTags(tts_text),
      pause_after_ms: asNonNegativeInt(raw.pause_after_ms, 0),
      fish_params: {},
    };
    const stageDirection = asString(raw.stage_direction);
    if (stageDirection) segment.stage_direction = stageDirection;
    const pronunciationNotes = asStringArray(raw.pronunciation_notes);
    if (pronunciationNotes.length) segment.pronunciation_notes = pronunciationNotes;
    segments.push(segment);
  }

  if (segments.length > 0) return segments;

  return [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: roles[0]?.role_id ?? "narrator",
      role_name: roles[0]?.role_name ?? "Narrator",
      segment_type: "narration",
      original_text: "",
      optimized_text: "",
      tts_text: "",
      emotion_tags: [],
      pause_after_ms: 0,
      fish_params: {},
    },
  ];
}

export function normalizeAiProject(
  raw: unknown,
  options?: { optimizeMode?: AiOptimizeMode; sourceText?: string }
): AiOptimizedProject {
  const root = asRecord(raw) ?? {};
  const roles = normalizeRoles(root.roles);
  const segments = normalizeSegments(root.segments, roles);
  const sourceText = options?.sourceText?.trim();

  if (sourceText && segments.length === 1 && !segments[0].tts_text.trim()) {
    segments[0] = {
      ...segments[0],
      original_text: sourceText,
      optimized_text: sourceText,
      tts_text: sourceText,
    };
  }

  const normalized: AiOptimizedProject = {
    title: asString(root.title, sourceText?.slice(0, 60) || "Untitled"),
    language: asString(root.language, "auto"),
    summary: asString(root.summary, "AI optimized project"),
    mode: normalizeProjectMode(root.mode, options?.optimizeMode),
    roles,
    segments,
    warnings: asStringArray(root.warnings),
  };

  const validated = aiOptimizedProjectSchema.safeParse(normalized);
  if (!validated.success) {
    throw new Error(`Failed to normalize AI project: ${validated.error.message}`);
  }

  return validated.data;
}