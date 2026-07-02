import { create } from "zustand";
import type { FishTTSRequest } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { apiFetch } from "../utils/api";

type SettingsState = {
  fishModel: string;
  deepseekModel: string;
  defaultFishParams: FishTTSRequest;
  loaded: boolean;
  load: () => Promise<void>;
  setDeepseekModel: (model: string) => void;
  setDefaultFishParams: (params: FishTTSRequest) => void;
};

export const useSettingsStore = create<SettingsState>((set) => ({
  fishModel: "s2.1-pro-free",
  deepseekModel: "deepseek-v4-flash",
  defaultFishParams: { ...defaultFishParams, text: "" },
  loaded: false,
  load: async () => {
    const data = await apiFetch<{
      fish_model: string;
      deepseek_default_model: string;
      default_fish_params: FishTTSRequest;
    }>("/settings");
    set({
      fishModel: data.fish_model,
      deepseekModel: data.deepseek_default_model,
      defaultFishParams: { ...data.default_fish_params, text: "" },
      loaded: true,
    });
  },
  setDeepseekModel: (model) => set({ deepseekModel: model }),
  setDefaultFishParams: (params) => set({ defaultFishParams: params }),
}));