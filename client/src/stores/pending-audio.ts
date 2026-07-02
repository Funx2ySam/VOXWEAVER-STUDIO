import { create } from "zustand";

type PendingItem = {
  key: string;
  label: string;
  downloaded: boolean;
};

type PendingAudioState = {
  items: PendingItem[];
  register: (key: string, label: string) => void;
  markDownloaded: (key: string) => void;
  hasUndownloaded: () => boolean;
  undownloadedCount: () => number;
};

export const usePendingAudioStore = create<PendingAudioState>((set, get) => ({
  items: [],
  register: (key, label) =>
    set((state) => {
      const existing = state.items.find((item) => item.key === key);
      if (existing) {
        return {
          items: state.items.map((item) =>
            item.key === key ? { ...item, label, downloaded: false } : item
          ),
        };
      }
      return { items: [...state.items, { key, label, downloaded: false }] };
    }),
  markDownloaded: (key) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.key === key ? { ...item, downloaded: true } : item
      ),
    })),
  hasUndownloaded: () => get().items.some((item) => !item.downloaded),
  undownloadedCount: () => get().items.filter((item) => !item.downloaded).length,
}));