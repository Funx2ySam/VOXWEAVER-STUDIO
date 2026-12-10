import { config } from "../config.js";
import { checkFfmpeg } from "./ffmpeg.js";
import { checkFishHealth } from "./fish.js";

export type HealthSnapshot = {
  fish: { ok: boolean; message: string };
  deepseek: { ok: boolean; message: string };
  ffmpeg: { ok: boolean; message: string };
};

const HEALTH_CACHE_TTL_MS = 60_000;
let cache: { data: HealthSnapshot; fetchedAt: number } | null = null;

async function runHealthChecks(): Promise<HealthSnapshot> {
  const fishHealth = await checkFishHealth();
  const ffmpegOk = await checkFfmpeg();
  let deepseekOk = false;
  let deepseekMessage = "DEEPSEEK_API_KEY not configured";
  if (config.deepseekApiKey) {
    try {
      const response = await fetch(`${config.deepseekBaseUrl}/models`, {
        headers: { Authorization: `Bearer ${config.deepseekApiKey}` },
        signal: AbortSignal.timeout(config.healthTimeoutMs),
      });
      deepseekOk = response.ok;
      deepseekMessage = response.ok ? "DeepSeek API reachable" : `DeepSeek error ${response.status}`;
    } catch (error) {
      deepseekMessage = error instanceof Error ? error.message : "Unknown error";
    }
  }
  return {
    fish: fishHealth,
    deepseek: { ok: deepseekOk, message: deepseekMessage },
    ffmpeg: { ok: ffmpegOk, message: ffmpegOk ? "ffmpeg available" : "ffmpeg not found" },
  };
}

export async function getCachedHealth(refresh = false): Promise<HealthSnapshot> {
  if (!refresh && cache && Date.now() - cache.fetchedAt < HEALTH_CACHE_TTL_MS) {
    return cache.data;
  }
  const data = await runHealthChecks();
  cache = { data, fetchedAt: Date.now() };
  return data;
}