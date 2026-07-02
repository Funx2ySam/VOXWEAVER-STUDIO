import { describe, expect, it } from "vitest";
import { normalizeAiProject } from "../ai-normalize.js";
import { aiOptimizedProjectSchema } from "../schemas.js";

describe("normalizeAiProject", () => {
  it("normalizes compact DeepSeek output with alias fields", () => {
    const project = normalizeAiProject(
      {
        title: "Test",
        language: "zh-CN",
        summary: "Simple test utterance",
        mode: "narration",
        roles: [
          {
            role_id: "narrator",
            name: "Narrator",
            voice_style: "neutral",
            voice_description: "Calm and clear",
          },
        ],
        segments: [
          {
            original_text: "你好，这是一段测试文本。",
            optimized_text: "你好，这是一段测试文本。",
            tts_text: "你好，这是一段测试文本。",
            role_id: "narrator",
            pause_after_ms: 0,
          },
        ],
        warnings: [],
      },
      { optimizeMode: "light", sourceText: "你好，这是一段测试文本。" }
    );

    expect(project.segments).toHaveLength(1);
    expect(project.segments[0].segment_id).toBe("seg_001");
    expect(project.segments[0].emotion_tags).toEqual([]);
    expect(project.roles[0].role_name).toBe("Narrator");
    expect(aiOptimizedProjectSchema.safeParse(project).success).toBe(true);
  });

  it("maps unknown mode aliases and minimal segment shape", () => {
    const project = normalizeAiProject({
      title: "",
      language: "zh-cn",
      summary: "测试文本",
      mode: "general",
      roles: [],
      segments: [{ text: "你好，这是一段测试文本。", speaker: "" }],
      warnings: [],
    });

    expect(project.mode).toBe("single_voice");
    expect(project.roles).toHaveLength(1);
    expect(project.segments[0].tts_text).toBe("你好，这是一段测试文本。");
    expect(project.segments[0].segment_type).toBe("narration");
    expect(aiOptimizedProjectSchema.safeParse(project).success).toBe(true);
  });

  it("extracts emotion tags from tts_text", () => {
    const project = normalizeAiProject({
      title: "Expressive",
      language: "en",
      summary: "test",
      mode: "single_voice",
      roles: [{ role_id: "narrator", role_name: "Narrator", role_type: "narrator" }],
      segments: [
        {
          segment_id: "seg_001",
          order: 1,
          role_id: "narrator",
          role_name: "Narrator",
          segment_type: "narration",
          original_text: "Hi",
          optimized_text: "[happy] Hi",
          tts_text: "[happy] Hi",
        },
      ],
    });

    expect(project.segments[0].emotion_tags).toEqual(["happy"]);
  });
});