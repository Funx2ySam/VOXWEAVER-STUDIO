import { Router } from "express";
import { defaultFishParams } from "@voxweaver/shared";
import { config } from "../config.js";
import { checkFfmpeg } from "../services/ffmpeg.js";
import { checkFishHealth } from "../services/fish.js";

export const settingsRouter = Router();

settingsRouter.get("/", async (_req, res) => {
  const fishHealth = await checkFishHealth();
  const ffmpegOk = await checkFfmpeg();
  let deepseekOk = false;
  let deepseekMessage = "DEEPSEEK_API_KEY not configured";
  if (config.deepseekApiKey) {
    try {
      const response = await fetch(`${config.deepseekBaseUrl}/models`, {
        headers: { Authorization: `Bearer ${config.deepseekApiKey}` },
      });
      deepseekOk = response.ok;
      deepseekMessage = response.ok ? "DeepSeek API reachable" : `DeepSeek error ${response.status}`;
    } catch (error) {
      deepseekMessage = error instanceof Error ? error.message : "Unknown error";
    }
  }

  res.json({
    fish_model: config.fishTtsModel,
    deepseek_default_model: config.deepseekDefaultModel,
    deepseek_models: ["deepseek-v4-flash", "deepseek-v4-pro"],
    default_fish_params: defaultFishParams,
    max_parallel_tts: config.maxParallelTts,
    max_parallel_ai: config.maxParallelAi,
    output_dir: config.outputDir,
    health: {
      fish: fishHealth,
      deepseek: { ok: deepseekOk, message: deepseekMessage },
      ffmpeg: { ok: ffmpegOk, message: ffmpegOk ? "ffmpeg available" : "ffmpeg not found" },
    },
  });
});