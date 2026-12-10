import { applyRoleStyleToTts } from "./role-style.js";
import type { AiOptimizedProject, FishAudioFormat, VoiceBinding } from "./types.js";

export const FISH_MODEL_IDS = [
  "s3-pro-free",
  "s3-pro",
  "drama-3",
  "s2.1-pro-free",
  "s2.1-pro",
  "s2-pro",
] as const;

export type FishModelId = (typeof FISH_MODEL_IDS)[number];

export const DEFAULT_FISH_MODEL: FishModelId = "s2.1-pro-free";

export type FishModelTier = "free" | "paid" | "legacy";

export type FishModelSpec = {
  id: FishModelId;
  label: string;
  tier: FishModelTier;
  description_zh: string;
  description_en: string;
  supportsScopedTags: boolean;
  supportsNativeMultiSpeaker: boolean;
  maxNativeSpeakers: number;
  supportedFormats: FishAudioFormat[];
  defaultChunkLength: number;
  recommendedFor: Array<"general" | "drama" | "audiobook" | "free_dev">;
};

export const FISH_MODELS: readonly FishModelSpec[] = [
  {
    id: "s3-pro-free",
    label: "S3 Pro (Free)",
    tier: "free",
    description_zh: "S3 旗舰模型免费层，支持 [标签] 与 <whisper>/<emphasis> 词级标签，适合开发调试（受公平使用限流）",
    description_en: "Free tier of S3 Pro with [bracket] & <whisper>/<emphasis> scoped tags; fair-use rate limits apply.",
    supportsScopedTags: true,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 16,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 200,
    recommendedFor: ["free_dev", "general"],
  },
  {
    id: "s3-pro",
    label: "S3 Pro",
    tier: "paid",
    description_zh: "官方推荐旗舰模型，低延迟、高发音鲁棒性、68+ 语种，支持词级标签与原生多说话人",
    description_en: "Recommended flagship model: low latency, high pronunciation accuracy, 68+ languages, scoped tags & multi-speaker.",
    supportsScopedTags: true,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 16,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 200,
    recommendedFor: ["general", "audiobook"],
  },
  {
    id: "drama-3",
    label: "Drama 3",
    tier: "paid",
    description_zh: "戏剧表演与有声剧专用模型，极强情绪表现与自然语言导演指令，支持词级标签与 16 角色原生对话",
    description_en: "Expressive performance & multi-character drama model with director cues, scoped tags & up to 16 native speakers.",
    supportsScopedTags: true,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 16,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 300,
    recommendedFor: ["drama", "audiobook"],
  },
  {
    id: "s2.1-pro-free",
    label: "S2.1 Pro (Free)",
    tier: "free",
    description_zh: "S2.1 免费层，兼容 80+ 语种与 [方括号] 情绪标签",
    description_en: "Free tier of S2.1 Pro supporting 80+ languages and [bracket] emotion tags.",
    supportsScopedTags: false,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 8,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 300,
    recommendedFor: ["free_dev"],
  },
  {
    id: "s2.1-pro",
    label: "S2.1 Pro",
    tier: "legacy",
    description_zh: "S2.1 稳定生产版，支持 80+ 语种与 [方括号] 情绪标签",
    description_en: "Stable S2.1 production model supporting 80+ languages and [bracket] cues.",
    supportsScopedTags: false,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 8,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 300,
    recommendedFor: ["general"],
  },
  {
    id: "s2-pro",
    label: "S2 Pro",
    tier: "legacy",
    description_zh: "上代 S2 兼容模型，支持 [方括号] 情绪标签与即时克隆",
    description_en: "Legacy S2 compatibility model with [bracket] cues and instant cloning.",
    supportsScopedTags: false,
    supportsNativeMultiSpeaker: true,
    maxNativeSpeakers: 8,
    supportedFormats: ["mp3", "wav", "opus", "pcm"],
    defaultChunkLength: 200,
    recommendedFor: [],
  },
] as const;

export const FISH_MODEL_MAP: Record<FishModelId, FishModelSpec> = Object.fromEntries(
  FISH_MODELS.map((spec) => [spec.id, spec])
) as Record<FishModelId, FishModelSpec>;

export function isKnownFishModel(id: string): id is FishModelId {
  return Object.prototype.hasOwnProperty.call(FISH_MODEL_MAP, id);
}

export function getFishModelSpec(id?: string): FishModelSpec | undefined {
  if (!id || !isKnownFishModel(id)) return undefined;
  return FISH_MODEL_MAP[id];
}

export function resolveEnabledFishModels(
  rawCsv?: string,
  defaultModel: string = DEFAULT_FISH_MODEL
): FishModelId[] {
  const parsed: FishModelId[] = [];
  const seen = new Set<FishModelId>();

  const candidates = rawCsv
    ? rawCsv
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [...FISH_MODEL_IDS];

  for (const candidate of candidates) {
    if (isKnownFishModel(candidate) && !seen.has(candidate)) {
      seen.add(candidate);
      parsed.push(candidate);
    }
  }

  if (isKnownFishModel(defaultModel) && !seen.has(defaultModel)) {
    parsed.unshift(defaultModel);
    seen.add(defaultModel);
  }

  if (parsed.length === 0) {
    return [DEFAULT_FISH_MODEL];
  }

  return parsed;
}

export type NativeDialogueSpeaker = {
  speaker_index: number;
  role_id: string;
  role_name: string;
  reference_id: string;
};

export type NativeDialoguePayload = {
  text: string;
  reference_ids: string[];
  speakers: NativeDialogueSpeaker[];
};

export function buildNativeDialoguePayload(
  project: AiOptimizedProject,
  roleVoiceBindings: Record<string, VoiceBinding>,
  modelId: FishModelId
): NativeDialoguePayload {
  const spec = FISH_MODEL_MAP[modelId];
  if (!spec.supportsNativeMultiSpeaker) {
    throw new Error(`Fish model "${modelId}" does not support native multi-speaker dialogue.`);
  }

  const sorted = [...project.segments].sort((a, b) => a.order - b.order);
  const speakers: NativeDialogueSpeaker[] = [];
  const speakerIndexByRole = new Map<string, number>();
  const lines: string[] = [];

  for (const segment of sorted) {
    if (segment.segment_type === "pause" || !segment.tts_text.trim()) continue;

    let speakerIndex = speakerIndexByRole.get(segment.role_id);
    const role = project.roles.find((r) => r.role_id === segment.role_id);

    if (speakerIndex === undefined) {
      const binding = roleVoiceBindings[segment.role_id] ?? role?.voice_binding;
      let referenceId: string | null = null;
      if (binding?.type === "reference_id" && binding.reference_id.trim()) {
        referenceId = binding.reference_id.trim();
      } else if (binding?.type === "persistent_clone") {
        if (binding.state !== "trained") {
          throw new Error(
            `Role "${segment.role_id}" persistent clone "${binding.title}" is not trained yet (state: ${binding.state}).`
          );
        }
        referenceId = binding.model_id;
      }

      if (!referenceId) {
        throw new Error(
          `Native multi-speaker dialogue requires every spoken role to bind a reference_id or trained persistent_clone (role "${segment.role_id}" uses "${binding?.type ?? "default"}").`
        );
      }

      speakerIndex = speakers.length;
      if (speakerIndex >= spec.maxNativeSpeakers) {
        throw new Error(
          `Model "${modelId}" supports at most ${spec.maxNativeSpeakers} speakers in native multi-speaker mode.`
        );
      }

      speakerIndexByRole.set(segment.role_id, speakerIndex);
      speakers.push({
        speaker_index: speakerIndex,
        role_id: segment.role_id,
        role_name: role?.role_name ?? segment.role_name,
        reference_id: referenceId,
      });
    }

    const styledText = applyRoleStyleToTts(segment.tts_text, role?.suggested_voice_style);
    lines.push(`<|speaker:${speakerIndex}|>${styledText}`);
  }

  if (!lines.length) {
    throw new Error("No spoken segments available for native multi-speaker dialogue.");
  }

  return {
    text: lines.join("\n"),
    reference_ids: speakers.map((s) => s.reference_id),
    speakers,
  };
}
