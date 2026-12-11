import { create } from "zustand";
import type {
  DeepseekPromptSettings,
  FishModelId,
  FishModelSpec,
  FishTTSRequest,
} from "@voxweaver/shared";
import {
  DEFAULT_FISH_MODEL,
  FISH_MODEL_IDS,
  FISH_MODELS,
  defaultFishParams,
} from "@voxweaver/shared";
import { apiFetch } from "../utils/api";

export type AiConfigPublic = {
  base_url: string;
  default_model: string;
  models: string[];
  has_api_key: boolean;
  api_key_masked: string;
  source: "saved" | "env";
};

export type AiConfigUpdateInput = {
  base_url?: string;
  api_key?: string;
  default_model?: string;
  models?: string[];
};

export type HealthSnapshot = {
  fish: { ok: boolean; message: string };
  ai?: { ok: boolean; message: string };
  deepseek: { ok: boolean; message: string };
  ffmpeg: { ok: boolean; message: string };
};

export type SettingsConfig = {
  fish_model: FishModelId;
  fish_models?: FishModelId[];
  fish_model_specs?: FishModelSpec[];
  ai_config?: AiConfigPublic;
  ai_default_model?: string;
  ai_models?: string[];
  ai_prompts?: DeepseekPromptSettings;
  deepseek_default_model: string;
  deepseek_models?: string[];
  default_fish_params?: FishTTSRequest;
  max_parallel_tts?: number;
  max_parallel_ai?: number;
  output_dir?: string;
  deepseek_prompts?: DeepseekPromptSettings;
};

type SettingsState = {
  fishModel: FishModelId;
  fishModels: FishModelId[];
  fishModelSpecs: FishModelSpec[];
  aiModel: string;
  aiModels: string[];
  /** @deprecated alias for aiModel */
  deepseekModel: string;
  defaultFishParams: FishTTSRequest;
  loaded: boolean;
  settingsConfig: SettingsConfig | null;
  health: HealthSnapshot | null;
  load: () => Promise<void>;
  loadSettingsConfig: () => Promise<SettingsConfig>;
  runHealthCheck: () => Promise<HealthSnapshot>;
  saveAiConfig: (input: AiConfigUpdateInput) => Promise<AiConfigPublic>;
  resetAiConfig: () => Promise<AiConfigPublic>;
  fetchAiModels: (input?: { base_url?: string; api_key?: string }) => Promise<string[]>;
  saveDeepseekPrompts: (prompts: DeepseekPromptSettings) => Promise<DeepseekPromptSettings>;
  resetDeepseekPrompts: () => Promise<DeepseekPromptSettings>;
  setFishModel: (model: FishModelId) => void;
  setAiModel: (model: string) => void;
  /** @deprecated alias for setAiModel */
  setDeepseekModel: (model: string) => void;
  setDefaultFishParams: (params: FishTTSRequest) => void;
};

function resolveAiModels(data: SettingsConfig): { defaultModel: string; models: string[] } {
  const defaultModel =
    data.ai_config?.default_model ||
    data.ai_default_model ||
    data.deepseek_default_model ||
    "gpt-4o-mini";
  const rawModels = data.ai_config?.models ?? data.ai_models ?? data.deepseek_models ?? [];
  const models = Array.from(new Set([defaultModel, ...rawModels].filter(Boolean)));
  return { defaultModel, models };
}

function applySettingsConfig(
  data: SettingsConfig,
  currentFishModel?: FishModelId,
  currentAiModel?: string
): Partial<SettingsState> {
  const models = data.fish_models?.length ? data.fish_models : [...FISH_MODEL_IDS];
  const specs = data.fish_model_specs?.length ? data.fish_model_specs : [...FISH_MODELS];
  const resolvedFish =
    currentFishModel && models.includes(currentFishModel) ? currentFishModel : data.fish_model;

  const { defaultModel, models: aiModels } = resolveAiModels(data);
  const resolvedAi =
    currentAiModel && aiModels.includes(currentAiModel) ? currentAiModel : defaultModel;

  return {
    fishModel: resolvedFish,
    fishModels: models,
    fishModelSpecs: specs,
    aiModel: resolvedAi,
    aiModels,
    deepseekModel: resolvedAi,
    defaultFishParams: { ...(data.default_fish_params ?? defaultFishParams), text: "" },
    settingsConfig: data,
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  fishModel: DEFAULT_FISH_MODEL,
  fishModels: [...FISH_MODEL_IDS],
  fishModelSpecs: [...FISH_MODELS],
  aiModel: "gpt-4o-mini",
  aiModels: ["gpt-4o-mini"],
  deepseekModel: "gpt-4o-mini",
  defaultFishParams: { ...defaultFishParams, text: "" },
  loaded: false,
  settingsConfig: null,
  health: null,
  load: async () => {
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set({
      ...applySettingsConfig(
        data,
        get().loaded ? get().fishModel : undefined,
        get().loaded ? get().aiModel : undefined
      ),
      loaded: true,
    });
  },
  loadSettingsConfig: async () => {
    const cached = get().settingsConfig;
    if (cached?.ai_config && (cached.ai_prompts || cached.deepseek_prompts)) return cached;
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set({
      ...applySettingsConfig(
        data,
        get().loaded ? get().fishModel : undefined,
        get().loaded ? get().aiModel : undefined
      ),
      loaded: true,
    });
    return data;
  },
  runHealthCheck: async () => {
    const data = await apiFetch<SettingsConfig & { health: HealthSnapshot }>(
      "/settings?refresh=true"
    );
    set({ health: data.health, settingsConfig: { ...get().settingsConfig, ...data } });
    return data.health;
  },
  saveAiConfig: async (input) => {
    const result = await apiFetch<{ ai_config: AiConfigPublic }>("/settings/ai", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const ai_config = result.ai_config;
    const aiModels = Array.from(new Set([ai_config.default_model, ...ai_config.models].filter(Boolean)));
    set((state) => ({
      aiModel: ai_config.default_model,
      aiModels,
      deepseekModel: ai_config.default_model,
      health: null,
      settingsConfig: state.settingsConfig
        ? {
            ...state.settingsConfig,
            ai_config,
            ai_default_model: ai_config.default_model,
            ai_models: aiModels,
            deepseek_default_model: ai_config.default_model,
            deepseek_models: aiModels,
          }
        : null,
    }));
    return ai_config;
  },
  resetAiConfig: async () => {
    const result = await apiFetch<{ ai_config: AiConfigPublic }>("/settings/ai/reset", {
      method: "POST",
    });
    const ai_config = result.ai_config;
    const aiModels = Array.from(new Set([ai_config.default_model, ...ai_config.models].filter(Boolean)));
    set((state) => ({
      aiModel: ai_config.default_model,
      aiModels,
      deepseekModel: ai_config.default_model,
      health: null,
      settingsConfig: state.settingsConfig
        ? {
            ...state.settingsConfig,
            ai_config,
            ai_default_model: ai_config.default_model,
            ai_models: aiModels,
            deepseek_default_model: ai_config.default_model,
            deepseek_models: aiModels,
          }
        : null,
    }));
    return ai_config;
  },
  fetchAiModels: async (input) => {
    const result = await apiFetch<{ models: string[] }>("/settings/ai/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input ?? {}),
    });
    return result.models ?? [];
  },
  saveDeepseekPrompts: async (prompts) => {
    const result = await apiFetch<{ deepseek_prompts: DeepseekPromptSettings }>(
      "/settings/prompts",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prompts),
      }
    );
    set((state) => ({
      settingsConfig: state.settingsConfig
        ? {
            ...state.settingsConfig,
            ai_prompts: result.deepseek_prompts,
            deepseek_prompts: result.deepseek_prompts,
          }
        : ({
            ai_prompts: result.deepseek_prompts,
            deepseek_prompts: result.deepseek_prompts,
          } as SettingsConfig),
    }));
    return result.deepseek_prompts;
  },
  resetDeepseekPrompts: async () => {
    const result = await apiFetch<{ deepseek_prompts: DeepseekPromptSettings }>(
      "/settings/prompts/reset",
      { method: "POST" }
    );
    set((state) => ({
      settingsConfig: state.settingsConfig
        ? {
            ...state.settingsConfig,
            ai_prompts: result.deepseek_prompts,
            deepseek_prompts: result.deepseek_prompts,
          }
        : ({
            ai_prompts: result.deepseek_prompts,
            deepseek_prompts: result.deepseek_prompts,
          } as SettingsConfig),
    }));
    return result.deepseek_prompts;
  },
  setFishModel: (model) => set({ fishModel: model }),
  setAiModel: (model) => set({ aiModel: model, deepseekModel: model }),
  setDeepseekModel: (model) => set({ aiModel: model, deepseekModel: model }),
  setDefaultFishParams: (params) => set({ defaultFishParams: params }),
}));
