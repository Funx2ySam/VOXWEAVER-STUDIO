import { describe, expect, it } from "vitest";
import {
  buildNativeDialoguePayload,
  buildSystemPromptForFishModel,
  DEFAULT_DEEPSEEK_PROMPTS,
  FISH_MODEL_MAP,
  resolveEnabledFishModels,
} from "../index.js";
import type { AiOptimizedProject } from "../types.js";

const dialogueProject: AiOptimizedProject = {
  title: "Scene 1",
  language: "zh-CN",
  summary: "Two-speaker drama",
  mode: "multi_role",
  roles: [
    {
      role_id: "narrator",
      role_name: "旁白",
      role_type: "narrator",
      suggested_voice_style: "calm, deep",
    },
    {
      role_id: "hero",
      role_name: "主角",
      role_type: "character",
      suggested_voice_style: "young, urgent",
    },
  ],
  segments: [
    {
      segment_id: "seg_001",
      order: 1,
      role_id: "narrator",
      role_name: "旁白",
      segment_type: "narration",
      original_text: "夜色渐深。",
      optimized_text: "夜色渐深。",
      tts_text: "夜色渐深。",
      emotion_tags: [],
      fish_params: {},
    },
    {
      segment_id: "seg_002",
      order: 2,
      role_id: "hero",
      role_name: "主角",
      segment_type: "dialogue",
      original_text: "快走！",
      optimized_text: "快走！",
      tts_text: "[breathless]快走！",
      emotion_tags: ["breathless"],
      fish_params: {},
    },
  ],
};

describe("FishModelRegistry", () => {
  it("declares scoped tag support for S3 / Drama 3 and disables it for S2.1", () => {
    expect(FISH_MODEL_MAP["s3-pro"].supportsScopedTags).toBe(true);
    expect(FISH_MODEL_MAP["s3-pro-free"].supportsScopedTags).toBe(true);
    expect(FISH_MODEL_MAP["drama-3"].supportsScopedTags).toBe(true);
    expect(FISH_MODEL_MAP["s2.1-pro-free"].supportsScopedTags).toBe(false);
    expect(FISH_MODEL_MAP["s2.1-pro"].supportsScopedTags).toBe(false);
  });

  it("resolveEnabledFishModels filters invalid ids and ensures default model is included", () => {
    expect(resolveEnabledFishModels("drama-3, unknown-model, s3-pro-free", "s2.1-pro-free")).toEqual([
      "s2.1-pro-free",
      "drama-3",
      "s3-pro-free",
    ]);
  });

  it("buildNativeDialoguePayload builds speaker tags and reference_id array", () => {
    const payload = buildNativeDialoguePayload(
      dialogueProject,
      {
        narrator: { type: "reference_id", reference_id: "voice_narrator" },
        hero: {
          type: "persistent_clone",
          model_id: "voice_hero",
          title: "Hero Clone",
          state: "trained",
        },
      },
      "drama-3"
    );

    expect(payload.reference_ids).toEqual(["voice_narrator", "voice_hero"]);
    expect(payload.speakers).toHaveLength(2);
    expect(payload.text).toContain("<|speaker:0|>[calm, deep]夜色渐深。");
    expect(payload.text).toContain("<|speaker:1|>[breathless]快走！");
  });

  it("buildNativeDialoguePayload rejects default or untrained voice bindings", () => {
    expect(() =>
      buildNativeDialoguePayload(
        dialogueProject,
        {
          narrator: { type: "default" },
          hero: { type: "reference_id", reference_id: "voice_hero" },
        },
        "drama-3"
      )
    ).toThrow(/reference_id or trained persistent_clone/i);

    expect(() =>
      buildNativeDialoguePayload(
        dialogueProject,
        {
          narrator: { type: "reference_id", reference_id: "voice_narrator" },
          hero: {
            type: "persistent_clone",
            model_id: "voice_hero",
            title: "Hero Clone",
            state: "training",
          },
        },
        "drama-3"
      )
    ).toThrow(/not trained yet/i);
  });

  it("adapts system prompt rules for drama-3 vs s2.1-pro-free", () => {
    const dramaPrompt = buildSystemPromptForFishModel(DEFAULT_DEEPSEEK_PROMPTS, "drama-3");
    expect(dramaPrompt).toContain("<whisper>");
    expect(dramaPrompt).toContain("Drama 3");

    const s2Prompt = buildSystemPromptForFishModel(DEFAULT_DEEPSEEK_PROMPTS, "s2.1-pro-free");
    expect(s2Prompt).toContain("Do NOT use XML-style scoped tags");
  });
});
