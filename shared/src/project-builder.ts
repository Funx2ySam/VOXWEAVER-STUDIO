import type { AiOptimizedProject, AiOptimizeMode } from "./types.js";
import { DEFAULT_MODE_PROMPTS, type DeepseekModePromptKey, type DeepseekPromptSettings } from "./ai-prompts.js";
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

export function getModeUserPrompt(
  mode: AiOptimizeMode,
  text: string,
  customPrompt?: string,
  promptSettings?: Pick<DeepseekPromptSettings, "mode_prompts">
): string {
  const prompts = promptSettings?.mode_prompts ?? DEFAULT_MODE_PROMPTS;

  if (mode === "custom" && customPrompt) {
    return `${customPrompt}\n\nOriginal text:\n${text}`;
  }
  if (mode in prompts) {
    return `${prompts[mode as DeepseekModePromptKey]}\n\nOriginal text:\n${text}`;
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