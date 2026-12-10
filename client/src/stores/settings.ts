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

export type HealthSnapshot = {
  fish: { ok: boolean; message: string };
  deepseek: { ok: boolean; message: string };
  ffmpeg: { ok: boolean; message: string };
};

export type SettingsConfig = {
  fish_model: FishModelId;
  fish_models?: FishModelId[];
  fish_model_specs?: FishModelSpec[];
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
  deepseekModel: string;
  defaultFishParams: FishTTSRequest;
  loaded: boolean;
  settingsConfig: SettingsConfig | null;
  health: HealthSnapshot | null;
  load: () => Promise<void>;
  loadSettingsConfig: () => Promise<SettingsConfig>;
  runHealthCheck: () => Promise<HealthSnapshot>;
  saveDeepseekPrompts: (prompts: DeepseekPromptSettings) => Promise<DeepseekPromptSettings>;
  resetDeepseekPrompts: () => Promise<DeepseekPromptSettings>;
  setFishModel: (model: FishModelId) => void;
  setDeepseekModel: (model: string) => void;
  setDefaultFishParams: (params: FishTTSRequest) => void;
};

function applySettingsConfig(
  data: SettingsConfig,
  currentFishModel?: FishModelId
): Partial<SettingsState> {
  const models = data.fish_models?.length ? data.fish_models : [...FISH_MODEL_IDS];
  const specs = data.fish_model_specs?.length ? data.fish_model_specs : [...FISH_MODELS];
  const resolvedModel =
    currentFishModel && models.includes(currentFishModel) ? currentFishModel : data.fish_model;

  return {
    fishModel: resolvedModel,
    fishModels: models,
    fishModelSpecs: specs,
    deepseekModel: data.deepseek_default_model,
    defaultFishParams: { ...(data.default_fish_params ?? defaultFishParams), text: "" },
    settingsConfig: data,
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  fishModel: DEFAULT_FISH_MODEL,
  fishModels: [...FISH_MODEL_IDS],
  fishModelSpecs: [...FISH_MODELS],
  deepseekModel: "deepseek-v4-flash",
  defaultFishParams: { ...defaultFishParams, text: "" },
  loaded: false,
  settingsConfig: null,
  health: null,
  load: async () => {
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set({
      ...applySettingsConfig(data, get().loaded ? get().fishModel : undefined),
      loaded: true,
    });
  },
  loadSettingsConfig: async () => {
    const cached = get().settingsConfig;
    if (cached?.deepseek_prompts) return cached;
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set(applySettingsConfig(data, get().loaded ? get().fishModel : undefined));
    return data;
  },
  runHealthCheck: async () => {
    const data = await apiFetch<SettingsConfig & { health: HealthSnapshot }>("/settings?refresh=true");
    set({ health: data.health, settingsConfig: { ...get().settingsConfig, ...data } });
    return data.health;
  },
  saveDeepseekPrompts: async (prompts) => {
    const result = await apiFetch<{ deepseek_prompts: DeepseekPromptSettings }>("/settings/prompts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prompts),
    });
    set((state) => ({
      settingsConfig: state.settingsConfig
        ? { ...state.settingsConfig, deepseek_prompts: result.deepseek_prompts }
        : ({ deepseek_prompts: result.deepseek_prompts } as SettingsConfig),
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
        ? { ...state.settingsConfig, deepseek_prompts: result.deepseek_prompts }
        : ({ deepseek_prompts: result.deepseek_prompts } as SettingsConfig),
    }));
    return result.deepseek_prompts;
  },
  setFishModel: (model) => set({ fishModel: model }),
  setDeepseekModel: (model) => set({ deepseekModel: model }),
  setDefaultFishParams: (params) => set({ defaultFishParams: params }),
}));