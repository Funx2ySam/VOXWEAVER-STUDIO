import { create } from "zustand";
import type { FishTTSRequest } from "@voxweaver/shared";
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
  setDeepseekModel: (model: string) => void;
  setDefaultFishParams: (params: FishTTSRequest) => void;
};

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
    set({
      fishModel: data.fish_model,
      deepseekModel: data.deepseek_default_model,
      defaultFishParams: { ...data.default_fish_params, text: "" },
      settingsConfig: data,
      loaded: true,
    });
  },
  loadSettingsConfig: async () => {
    const cached = get().settingsConfig;
    if (cached) return cached;
    const data = await apiFetch<SettingsConfig & { default_fish_params: FishTTSRequest }>(
      "/settings?skip_health=true"
    );
    set({
      settingsConfig: data,
      fishModel: data.fish_model,
      deepseekModel: data.deepseek_default_model,
      defaultFishParams: { ...data.default_fish_params, text: "" },
    });
    return data;
  },
  runHealthCheck: async () => {
    const data = await apiFetch<SettingsConfig & { health: HealthSnapshot }>("/settings?refresh=true");
    set({ health: data.health, settingsConfig: data });
    return data.health;
  },
  setDeepseekModel: (model) => set({ deepseekModel: model }),
  setDefaultFishParams: (params) => set({ defaultFishParams: params }),
}));