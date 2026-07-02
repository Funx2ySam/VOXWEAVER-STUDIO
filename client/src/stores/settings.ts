import { create } from "zustand";
import type { DeepseekPromptSettings, FishTTSRequest } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { apiFetch } from "../utils/api";

export type HealthSnapshot = {
  fish: { ok: boolean; message: string };
  deepseek: { ok: boolean; message: string };
  ffmpeg: { ok: boolean; message: string };
};

export type SettingsConfig = {
  fish_model: string;
  deepseek_default_model: string;
  deepseek_models?: string[];
  default_fish_params?: FishTTSRequest;
  max_parallel_tts?: number;
  max_parallel_ai?: number;
  output_dir?: string;
  deepseek_prompts?: DeepseekPromptSettings;
};

type SettingsState = {
  fishModel: string;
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
  setDeepseekModel: (model: string) => void;
  setDefaultFishParams: (params: FishTTSRequest) => void;
};

function applySettingsConfig(data: SettingsConfig): Partial<SettingsState> {
  return {
    fishModel: data.fish_model,
    deepseekModel: data.deepseek_default_model,
    defaultFishParams: { ...(data.default_fish_params ?? defaultFishParams), text: "" },
    settingsConfig: data,
  };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  fishModel: "s2.1-pro-free",
  deepseekModel: "deepseek-v4-flash",
  defaultFishParams: { ...defaultFishParams, text: "" },
  loaded: false,
  settingsConfig: null,
  health: null,
  load: async () => {
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set({ ...applySettingsConfig(data), loaded: true });
  },
  loadSettingsConfig: async () => {
    const cached = get().settingsConfig;
    if (cached?.deepseek_prompts) return cached;
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set(applySettingsConfig(data));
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
        : { deepseek_prompts: result.deepseek_prompts } as SettingsConfig,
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
        : { deepseek_prompts: result.deepseek_prompts } as SettingsConfig,
    }));
    return result.deepseek_prompts;
  },
  setDeepseekModel: (model) => set({ deepseekModel: model }),
  setDefaultFishParams: (params) => set({ defaultFishParams: params }),
}));