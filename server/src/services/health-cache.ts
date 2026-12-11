import { requestAiModels, resolveEffectiveAiConfig } from "./ai-config.js";
import { checkFfmpeg } from "./ffmpeg.js";
import { checkFishHealth } from "./fish.js";

export type HealthSnapshot = {
  fish: { ok: boolean; message: string };
  ai: { ok: boolean; message: string };
  deepseek: { ok: boolean; message: string };
  ffmpeg: { ok: boolean; message: string };
};

const HEALTH_CACHE_TTL_MS = 60_000;
let cache: { data: HealthSnapshot; fetchedAt: number } | null = null;
let cacheGeneration = 0;

export function invalidateHealthCache(): void {
  cache = null;
  cacheGeneration++;
}

async function checkAiHealth(): Promise<HealthSnapshot["ai"]> {
  try {
    const effective = await resolveEffectiveAiConfig();
    const response = await requestAiModels(effective.base_url, effective.api_key);
    return {
      ok: response.ok,
      message: response.ok ? "AI API reachable" : `AI API error ${response.status}`,
    };
  } catch {
    return { ok: false, message: "AI API unreachable" };
  }
}

async function runHealthChecks(): Promise<HealthSnapshot> {
  const [fish, ai, ffmpegOk] = await Promise.all([checkFishHealth(), checkAiHealth(), checkFfmpeg()]);
  return {
    fish,
    ai,
    deepseek: ai,
    ffmpeg: { ok: ffmpegOk, message: ffmpegOk ? "ffmpeg available" : "ffmpeg not found" },
  };
}

export async function getCachedHealth(refresh = false): Promise<HealthSnapshot> {
  if (!refresh && cache && Date.now() - cache.fetchedAt < HEALTH_CACHE_TTL_MS) {
    return cache.data;
  }
  const generation = cacheGeneration;
  const data = await runHealthChecks();
  if (generation === cacheGeneration) {
    cache = { data, fetchedAt: Date.now() };
  }
  return data;
}
