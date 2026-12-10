import { Router } from "express";
import { z } from "zod";
import { defaultFishParams } from "@voxweaver/shared";
import { config } from "../config.js";
import { getCachedHealth } from "../services/health-cache.js";
import {
  loadDeepseekPrompts,
  resetDeepseekPrompts,
  saveDeepseekPrompts,
} from "../services/prompt-settings.js";

const modePromptsSchema = z.object({
  light: z.string().min(1),
  expressive: z.string().min(1),
  narration: z.string().min(1),
  multi_role: z.string().min(1),
});

const promptsSchema = z.object({
  system_prompt: z.string().min(1),
  review_extra_rules: z.string().min(1),
  mode_prompts: modePromptsSchema,
});

export const settingsRouter = Router();

settingsRouter.get("/", async (req, res, next) => {
  try {
    const skipHealth = req.query.skip_health === "true";
    const refresh = req.query.refresh === "true";
    const deepseek_prompts = await loadDeepseekPrompts();

    const payload: Record<string, unknown> = {
      fish_model: config.fishTtsModel,
      fish_models: config.fishEnabledModels,
      fish_model_specs: config.fishEnabledModelSpecs,
      deepseek_default_model: config.deepseekDefaultModel,
      deepseek_models: ["deepseek-v4-flash", "deepseek-v4-pro"],
      default_fish_params: defaultFishParams,
      max_parallel_tts: config.maxParallelTts,
      max_parallel_ai: config.maxParallelAi,
      output_dir: config.outputDir,
      deepseek_prompts,
    };

    if (!skipHealth) {
      payload.health = await getCachedHealth(refresh);
    }

    res.json(payload);
  } catch (error) {
    next(error);
  }
});

settingsRouter.put("/prompts", async (req, res, next) => {
  try {
    const body = promptsSchema.parse(req.body);
    const saved = await saveDeepseekPrompts(body);
    res.json({ deepseek_prompts: saved });
  } catch (error) {
    next(error);
  }
});

settingsRouter.post("/prompts/reset", async (_req, res, next) => {
  try {
    const saved = await resetDeepseekPrompts();
    res.json({ deepseek_prompts: saved });
  } catch (error) {
    next(error);
  }
});