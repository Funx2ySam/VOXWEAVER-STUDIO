import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  DEFAULT_FISH_MODEL,
  FISH_MODEL_MAP,
  isKnownFishModel,
  resolveEnabledFishModels,
  type FishModelId,
  type FishModelSpec,
} from "@voxweaver/shared";
import { AppError } from "./utils/errors.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(rootDir, ".env") });
dotenv.config({ path: path.join(rootDir, ".env.local") });

function env(key: string, fallback = ""): string {
  return process.env[key] ?? fallback;
}

function positiveInt(key: string, fallback: number): number {
  const parsed = Number(env(key, String(fallback)));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function normalizeAiModels(models: string[], defaultModel: string): string[] {
  return [...new Set([...models.map((model) => model.trim()).filter(Boolean), defaultModel])];
}

export const config = {
  get host() {
    return env("HOST", "127.0.0.1");
  },
  get port() {
    return positiveInt("PORT", 3001);
  },
  get clientUrl() {
    return env("CLIENT_URL", "http://localhost:5173");
  },
  get fishApiKey() {
    return env("FISH_API_KEY");
  },
  get aiApiKey() {
    return env("OPENAI_API_KEY") || env("DEEPSEEK_API_KEY");
  },
  get aiBaseUrl() {
    return (env("OPENAI_BASE_URL") || env("DEEPSEEK_BASE_URL") || "https://api.openai.com/v1").replace(/\/+$/, "");
  },
  get aiDefaultModel() {
    return env("OPENAI_DEFAULT_MODEL") || env("DEEPSEEK_DEFAULT_MODEL") || "gpt-4o-mini";
  },
  get aiModels() {
    const models = env("OPENAI_MODELS") || env("DEEPSEEK_MODELS");
    return normalizeAiModels(models.split(","), this.aiDefaultModel);
  },
  get deepseekApiKey() {
    return this.aiApiKey;
  },
  get fishBaseUrl() {
    return env("FISH_BASE_URL", "https://api.fish.audio");
  },
  get fishTtsModel(): FishModelId {
    const raw = env("FISH_TTS_MODEL", DEFAULT_FISH_MODEL).trim();
    return isKnownFishModel(raw) ? raw : DEFAULT_FISH_MODEL;
  },
  get fishEnabledModels(): FishModelId[] {
    return resolveEnabledFishModels(process.env.FISH_ENABLED_MODELS, this.fishTtsModel);
  },
  get fishEnabledModelSpecs(): FishModelSpec[] {
    return this.fishEnabledModels.map((id) => FISH_MODEL_MAP[id]);
  },
  get deepseekBaseUrl() {
    return this.aiBaseUrl;
  },
  get deepseekDefaultModel() {
    return this.aiDefaultModel;
  },
  get outputDir() {
    return path.resolve(rootDir, env("OUTPUT_DIR", "outputs"));
  },
  get uploadDir() {
    return path.resolve(rootDir, env("UPLOAD_DIR", "uploads"));
  },
  get tempDir() {
    return path.resolve(rootDir, env("TEMP_DIR", "temp"));
  },
  get maxTxtFileSizeMb() {
    return positiveInt("MAX_TXT_FILE_SIZE_MB", 10);
  },
  get maxAudioFileSizeMb() {
    return positiveInt("MAX_AUDIO_FILE_SIZE_MB", 50);
  },
  get maxBatchFiles() {
    return positiveInt("MAX_BATCH_FILES", 50);
  },
  get maxReferenceFiles() {
    return positiveInt("MAX_REFERENCE_FILES", 10);
  },
  get maxParallelTts() {
    return positiveInt("MAX_PARALLEL_TTS", 2);
  },
  get maxParallelAi() {
    return positiveInt("MAX_PARALLEL_AI", 2);
  },
  get requestTimeoutMs() {
    return positiveInt("REQUEST_TIMEOUT_MS", 120_000);
  },
  get healthTimeoutMs() {
    return positiveInt("HEALTH_TIMEOUT_MS", 15_000);
  },
  rootDir,
  get isTest() {
    return process.env.NODE_ENV === "test" || process.env.VITEST === "true";
  },
};

export function resolveAllowedFishModel(requested?: string): FishModelId {
  if (!requested || !requested.trim()) {
    return config.fishTtsModel;
  }
  const normalized = requested.trim();
  const allowed = config.fishEnabledModels;
  if (!isKnownFishModel(normalized) || !allowed.includes(normalized)) {
    throw new AppError(
      `Fish model "${normalized}" is not enabled on this server. Allowed models: ${allowed.join(", ")}`,
      400
    );
  }
  return normalized;
}
