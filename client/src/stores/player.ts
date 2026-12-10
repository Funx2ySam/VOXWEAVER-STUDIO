import { create } from "zustand";

export type GlobalAudioTrack = {
  url: string;
  title: string;
  subtitle?: string;
  downloadHref?: string;
  audioKey?: string;
};

type PlayerState = {
  track: GlobalAudioTrack | null;
  playVersion: number;
  playTrack: (track: GlobalAudioTrack) => void;
  clear: () => void;
};

export const usePlayerStore = create<PlayerState>((set) => ({
  track: null,
  playVersion: 0,
  playTrack: (track) => set((state) => ({ track, playVersion: state.playVersion + 1 })),
  clear: () => set({ track: null }),
}));
