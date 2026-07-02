import type { AiOptimizedProject, AiOptimizeMode } from "./types.js";
import { defaultFishParams } from "./schemas.js";

export function buildPassthroughProject(
  text: string,
  outputLanguage = "auto"
): AiOptimizedProject {
  const trimmed = text.trim();
  return {
    title: trimmed.slice(0, 60) || "Untitled",
    language: outputLanguage,
    summary: "Original text passed through without AI optimization.",
    mode: "single_voice",
    roles: [
      {
        role_id: "narrator",
        role_name: "Narrator",
        role_type: "narrator",
        description: "Default single-voice narrator",
        suggested_voice_style: "neutral",
      },
    ],
    segments: [
      {
        segment_id: "seg_001",
        order: 1,
        role_id: "narrator",
        role_name: "Narrator",
        segment_type: "narration",
        original_text: trimmed,
        optimized_text: trimmed,
        tts_text: trimmed,
        emotion_tags: [],
        pause_after_ms: 0,
        fish_params: {},
      },
    ],
    warnings: [],
  };
}

export function getModeUserPrompt(mode: AiOptimizeMode, text: string, customPrompt?: string): string {
  const prompts: Record<Exclude<AiOptimizeMode, "none" | "custom">, string> = {
    light:
      "Apply light optimization: fix punctuation, sentence breaks, pauses, and number pronunciation for TTS.",
    expressive:
      "Add appropriate Fish S2 square-bracket emotion and tone cues for expressive delivery.",
    narration: "Optimize as professional narration suitable for audiobooks or documentaries.",
    multi_role:
      "Split into narrator and character roles with stable role_id values and natural dialogue segments. For each role, set suggested_voice_style with gender and delivery cues (e.g. mysterious, cool, female). Prefix each segment tts_text with the role style in Fish S2 square brackets, e.g. [mysterious, cool, female]台词内容.",
  };

  if (mode === "custom" && customPrompt) {
    return `${customPrompt}\n\nOriginal text:\n${text}`;
  }
  if (mode in prompts) {
    return `${prompts[mode as keyof typeof prompts]}\n\nOriginal text:\n${text}`;
  }
  return text;
}

export function mergeFishParams(
  ...layers: Array<Partial<typeof defaultFishParams>>
): typeof defaultFishParams {
  const result = { ...defaultFishParams };
  for (const layer of layers) {
    if (!layer) continue;
    if (layer.prosody) {
      result.prosody = { ...result.prosody, ...layer.prosody };
    }
    Object.assign(result, { ...layer, prosody: result.prosody });
  }
  return result;
}