import { Router } from "express";
import { defaultFishParams } from "@voxweaver/shared";
import { config } from "../config.js";
import { getCachedHealth } from "../services/health-cache.js";

export const settingsRouter = Router();

settingsRouter.get("/", async (req, res) => {
  const skipHealth = req.query.skip_health === "true";
  const refresh = req.query.refresh === "true";

  const payload: Record<string, unknown> = {
    fish_model: config.fishTtsModel,
    deepseek_default_model: config.deepseekDefaultModel,
    deepseek_models: ["deepseek-v4-flash", "deepseek-v4-pro"],
    default_fish_params: defaultFishParams,
    max_parallel_tts: config.maxParallelTts,
    max_parallel_ai: config.maxParallelAi,
    output_dir: config.outputDir,
  };

  if (!skipHealth) {
    payload.health = await getCachedHealth(refresh);
  }

  res.json(payload);
});