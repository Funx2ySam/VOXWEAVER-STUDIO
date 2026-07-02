import path from "node:path";
import {
  DEFAULT_DEEPSEEK_PROMPTS,
  type DeepseekModePromptKey,
  type DeepseekPromptSettings,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { readJsonFile, writeFileSafe } from "../storage/filesystem.js";

const MODE_KEYS: DeepseekModePromptKey[] = ["light", "expressive", "narration", "multi_role"];

function promptsPath(): string {
  return path.join(config.outputDir, "settings", "deepseek-prompts.json");
}

function mergePromptSettings(partial: Partial<DeepseekPromptSettings>): DeepseekPromptSettings {
  return {
    system_prompt: partial.system_prompt?.trim() || DEFAULT_DEEPSEEK_PROMPTS.system_prompt,
    review_extra_rules:
      partial.review_extra_rules?.trim() || DEFAULT_DEEPSEEK_PROMPTS.review_extra_rules,
    mode_prompts: {
      ...DEFAULT_DEEPSEEK_PROMPTS.mode_prompts,
      ...partial.mode_prompts,
    },
  };
}

export async function loadDeepseekPrompts(): Promise<DeepseekPromptSettings> {
  const stored = await readJsonFile<Partial<DeepseekPromptSettings>>(promptsPath());
  if (!stored) return { ...DEFAULT_DEEPSEEK_PROMPTS, mode_prompts: { ...DEFAULT_DEEPSEEK_PROMPTS.mode_prompts } };
  return mergePromptSettings(stored);
}

export async function saveDeepseekPrompts(
  input: DeepseekPromptSettings
): Promise<DeepseekPromptSettings> {
  const merged = mergePromptSettings(input);
  for (const key of MODE_KEYS) {
    if (!merged.mode_prompts[key]?.trim()) {
      merged.mode_prompts[key] = DEFAULT_DEEPSEEK_PROMPTS.mode_prompts[key];
    }
  }
  await writeFileSafe(promptsPath(), JSON.stringify(merged, null, 2));
  return merged;
}

export async function resetDeepseekPrompts(): Promise<DeepseekPromptSettings> {
  const defaults = {
    ...DEFAULT_DEEPSEEK_PROMPTS,
    mode_prompts: { ...DEFAULT_DEEPSEEK_PROMPTS.mode_prompts },
  };
  await writeFileSafe(promptsPath(), JSON.stringify(defaults, null, 2));
  return defaults;
}