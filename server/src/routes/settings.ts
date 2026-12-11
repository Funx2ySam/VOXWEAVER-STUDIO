import { Router } from "express";
import { z } from "zod";
import { defaultFishParams } from "@voxweaver/shared";
import { config } from "../config.js";
import {
  aiConfigSchema,
  aiConnectionSchema,
  loadPublicAiConfig,
  normalizeAiBaseUrl,
  requestAiModels,
  resetAiConfig,
  resolveEffectiveAiConfig,
  saveAiConfig,
} from "../services/ai-config.js";
import { getCachedHealth, invalidateHealthCache } from "../services/health-cache.js";
import {
  loadDeepseekPrompts,
  resetDeepseekPrompts,
  saveDeepseekPrompts,
} from "../services/prompt-settings.js";
import { AppError } from "../utils/errors.js";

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
    const [ai_config, ai_prompts] = await Promise.all([loadPublicAiConfig(), loadDeepseekPrompts()]);

    const payload: Record<string, unknown> = {
      fish_model: config.fishTtsModel,
      fish_models: config.fishEnabledModels,
      fish_model_specs: config.fishEnabledModelSpecs,
      ai_config,
      ai_default_model: ai_config.default_model,
      ai_models: ai_config.models,
      ai_prompts,
      deepseek_default_model: ai_config.default_model,
      deepseek_models: ai_config.models,
      default_fish_params: defaultFishParams,
      max_parallel_tts: config.maxParallelTts,
      max_parallel_ai: config.maxParallelAi,
      output_dir: config.outputDir,
      deepseek_prompts: ai_prompts,
    };

    if (!skipHealth) {
      payload.health = await getCachedHealth(refresh);
    }

    res.json(payload);
  } catch (error) {
    next(error);
  }
});

settingsRouter.put("/ai", async (req, res, next) => {
  try {
    const ai_config = await saveAiConfig(aiConfigSchema.parse(req.body));
    invalidateHealthCache();
    res.json({ ai_config });
  } catch (error) {
    next(error);
  }
});

settingsRouter.post("/ai/reset", async (_req, res, next) => {
  try {
    const ai_config = await resetAiConfig();
    invalidateHealthCache();
    res.json({ ai_config });
  } catch (error) {
    next(error);
  }
});

const modelListSchema = z.object({
  data: z.array(z.unknown()).optional(),
  models: z.array(z.unknown()).optional(),
});
const modelEntrySchema = z.object({ id: z.string().trim().min(1) });

settingsRouter.post("/ai/models", async (req, res, next) => {
  try {
    const body = aiConnectionSchema.parse(req.body ?? {});
    const effective = await resolveEffectiveAiConfig();
    const baseUrl = normalizeAiBaseUrl(body.base_url ?? "") || effective.base_url;
    const apiKey = body.api_key ?? effective.api_key;
    const response = await requestAiModels(baseUrl, apiKey).catch(() => {
      throw new AppError("AI API unreachable", 502);
    });
    if (!response.ok) {
      throw new AppError(`AI API error ${response.status}`, 502);
    }

    const data = modelListSchema.safeParse(await response.json().catch(() => null));
    if (!data.success || (!data.data.data && !data.data.models)) {
      throw new AppError("AI API returned an invalid model list", 502);
    }
    const ids = new Set<string>();
    for (const entry of data.data.data ?? data.data.models ?? []) {
      const model = modelEntrySchema.safeParse(entry);
      if (model.success) ids.add(model.data.id);
    }
    res.json({ models: [...ids].sort() });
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
