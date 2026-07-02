import { describe, expect, it } from "vitest";
import { DEFAULT_DEEPSEEK_PROMPTS } from "../ai-prompts.js";
import { getModeUserPrompt } from "../project-builder.js";

describe("getModeUserPrompt", () => {
  it("uses custom narration prompt from settings", () => {
    const prompt = getModeUserPrompt("narration", "你好。", undefined, {
      mode_prompts: {
        ...DEFAULT_DEEPSEEK_PROMPTS.mode_prompts,
        narration: "Every tts_text must start with [calm].",
      },
    });
    expect(prompt).toContain("Every tts_text must start with [calm].");
    expect(prompt).toContain("你好。");
  });
});