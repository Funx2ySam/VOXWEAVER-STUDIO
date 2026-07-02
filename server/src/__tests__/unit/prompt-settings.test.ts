import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_DEEPSEEK_PROMPTS } from "@voxweaver/shared";
import { config } from "../../config.js";
import {
  loadDeepseekPrompts,
  resetDeepseekPrompts,
  saveDeepseekPrompts,
} from "../../services/prompt-settings.js";

const promptsFile = path.join(config.outputDir, "settings", "deepseek-prompts.json");

afterEach(async () => {
  await fs.rm(promptsFile, { force: true });
});

describe("prompt-settings", () => {
  it("returns defaults when no file exists", async () => {
    const prompts = await loadDeepseekPrompts();
    expect(prompts.system_prompt).toBe(DEFAULT_DEEPSEEK_PROMPTS.system_prompt);
    expect(prompts.mode_prompts.narration).toContain("Fish S2 tags");
  });

  it("persists and reloads custom prompts", async () => {
    const custom = {
      ...DEFAULT_DEEPSEEK_PROMPTS,
      mode_prompts: {
        ...DEFAULT_DEEPSEEK_PROMPTS.mode_prompts,
        narration: "Custom narration prompt with [serious].",
      },
    };
    await saveDeepseekPrompts(custom);
    const loaded = await loadDeepseekPrompts();
    expect(loaded.mode_prompts.narration).toBe("Custom narration prompt with [serious].");
  });

  it("reset restores defaults", async () => {
    await saveDeepseekPrompts({
      ...DEFAULT_DEEPSEEK_PROMPTS,
      system_prompt: "temporary",
      mode_prompts: DEFAULT_DEEPSEEK_PROMPTS.mode_prompts,
    });
    const restored = await resetDeepseekPrompts();
    expect(restored.system_prompt).toBe(DEFAULT_DEEPSEEK_PROMPTS.system_prompt);
  });
});