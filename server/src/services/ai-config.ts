import fs from "node:fs/promises";
import path from "node:path";
import type { AiConfigPublic } from "@voxweaver/shared";
import { z } from "zod";
import { config, normalizeAiModels } from "../config.js";
import { readJsonFile, writeJsonFile } from "../storage/filesystem.js";
import { AppError } from "../utils/errors.js";

export const aiConnectionSchema = z.object({
  base_url: z.string().optional(),
  api_key: z.string().optional(),
});

export const aiConfigSchema = aiConnectionSchema.extend({
  default_model: z.string().optional(),
  models: z.array(z.string()).optional(),
});

type SavedAiConfig = z.infer<typeof aiConfigSchema>;
type EffectiveAiConfig = {
  base_url: string;
  api_key: string;
  default_model: string;
  models: string[];
  source: AiConfigPublic["source"];
};

function aiConfigPath(): string {
  return path.join(config.outputDir, "settings", "ai-config.json");
}

async function readSavedAiConfig(file: string): Promise<SavedAiConfig | undefined> {
  const result = aiConfigSchema.safeParse(await readJsonFile<unknown>(file));
  return result.data;
}

export function normalizeAiBaseUrl(value: string): string {
  const url = value.trim();
  if (url && (!/^https?:\/\//i.test(url) || !URL.canParse(url))) {
    throw new AppError("AI base URL must be a valid http:// or https:// URL", 400);
  }
  return url.replace(/\/+$/, "");
}

export function requestAiModels(baseUrl: string, apiKey: string): Promise<Response> {
  return fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    signal: AbortSignal.timeout(config.healthTimeoutMs),
  });
}

export async function resolveEffectiveAiConfig(): Promise<EffectiveAiConfig> {
  const saved = await readSavedAiConfig(aiConfigPath());
  const defaultModel = saved?.default_model?.trim() || config.aiDefaultModel;
  return {
    base_url: saved?.base_url?.trim().replace(/\/+$/, "") || config.aiBaseUrl,
    api_key: saved?.api_key ?? config.aiApiKey,
    default_model: defaultModel,
    models: normalizeAiModels(saved?.models ?? config.aiModels, defaultModel),
    source: saved ? "saved" : "env",
  };
}

export function toPublicAiConfig(effective: EffectiveAiConfig): AiConfigPublic {
  const { base_url, api_key, default_model, models, source } = effective;
  let masked = "";
  if (api_key) {
    masked = api_key.length >= 10 ? `${api_key.slice(0, 3)}...${api_key.slice(-4)}` : "****";
  }
  return { base_url, default_model, models, source, has_api_key: Boolean(api_key), api_key_masked: masked };
}

export async function loadPublicAiConfig(): Promise<AiConfigPublic> {
  return toPublicAiConfig(await resolveEffectiveAiConfig());
}

let pendingWrite: Promise<unknown> = Promise.resolve();

function updateAiConfig(update: (file: string) => Promise<void>): Promise<AiConfigPublic> {
  const file = aiConfigPath();
  const operation = pendingWrite.then(async () => {
    await update(file);
    return loadPublicAiConfig();
  });
  pendingWrite = operation.catch(() => undefined);
  return operation;
}

export async function saveAiConfig(input: SavedAiConfig): Promise<AiConfigPublic> {
  const baseUrl = input.base_url === undefined ? undefined : normalizeAiBaseUrl(input.base_url);
  return updateAiConfig(async (file) => {
    const saved = await readSavedAiConfig(file) ?? {};
    if (baseUrl !== undefined) saved.base_url = baseUrl;
    if (input.api_key !== undefined) saved.api_key = input.api_key;
    if (input.default_model !== undefined) saved.default_model = input.default_model;
    if (input.models !== undefined) saved.models = input.models;
    await writeJsonFile(file, saved, 0o600);
  });
}

export async function resetAiConfig(): Promise<AiConfigPublic> {
  return updateAiConfig((file) => fs.rm(file, { force: true }));
}
