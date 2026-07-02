import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(rootDir, ".env") });
dotenv.config({ path: path.join(rootDir, ".env.local") });

function env(key: string, fallback = ""): string {
  return process.env[key] ?? fallback;
}

export const config = {
  get port() {
    return Number(env("PORT", "3001"));
  },
  get clientUrl() {
    return env("CLIENT_URL", "http://localhost:5173");
  },
  get fishApiKey() {
    return env("FISH_API_KEY");
  },
  get deepseekApiKey() {
    return env("DEEPSEEK_API_KEY");
  },
  get fishBaseUrl() {
    return env("FISH_BASE_URL", "https://api.fish.audio");
  },
  get fishTtsModel() {
    return env("FISH_TTS_MODEL", "s2.1-pro-free");
  },
  get deepseekBaseUrl() {
    return env("DEEPSEEK_BASE_URL", "https://api.deepseek.com");
  },
  get deepseekDefaultModel() {
    return env("DEEPSEEK_DEFAULT_MODEL", "deepseek-v4-flash");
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
    return Number(env("MAX_TXT_FILE_SIZE_MB", "10"));
  },
  get maxAudioFileSizeMb() {
    return Number(env("MAX_AUDIO_FILE_SIZE_MB", "50"));
  },
  get maxBatchFiles() {
    return Number(env("MAX_BATCH_FILES", "50"));
  },
  get maxParallelTts() {
    return Number(env("MAX_PARALLEL_TTS", "2"));
  },
  get maxParallelAi() {
    return Number(env("MAX_PARALLEL_AI", "2"));
  },
  rootDir,
  get isTest() {
    return process.env.NODE_ENV === "test" || process.env.VITEST === "true";
  },
};