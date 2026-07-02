import { create } from "zustand";
import type { PendingAudioScope } from "../utils/pending-audio-scope";

type PendingItem = {
  key: string;
  label: string;
  downloaded: boolean;
  scope: PendingAudioScope;
};

type RegisterOptions = {
  replaceScope?: boolean;
  reset?: boolean;
};

type PendingAudioState = {
  items: PendingItem[];
  register: (key: string, label: string, scope: PendingAudioScope, options?: RegisterOptions) => void;
  unregister: (key: string) => void;
  markDownloaded: (key: string) => void;
  hasUndownloaded: (scope?: PendingAudioScope) => boolean;
  undownloadedCount: (scope?: PendingAudioScope) => number;
};

export const usePendingAudioStore = create<PendingAudioState>((set, get) => ({
  items: [],
  register: (key, label, scope, options) =>
    set((state) => {
      let items = options?.replaceScope
        ? state.items.filter((item) => item.scope !== scope)
        : state.items;
      const existing = items.find((item) => item.key === key);
      if (existing) {
        const downloaded = options?.reset ? false : existing.downloaded;
        return {
          items: items.map((item) =>
            item.key === key ? { ...item, label, scope, downloaded } : item
          ),
        };
      }
      return { items: [...items, { key, label, downloaded: false, scope }] };
    }),
  unregister: (key) =>
    set((state) => ({
      items: state.items.filter((item) => item.key !== key),
    })),
  markDownloaded: (key) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.key === key ? { ...item, downloaded: true } : item
      ),
    })),
  hasUndownloaded: (scope) => {
    const items = get().items;
    return items.some(
      (item) => !item.downloaded && (scope === undefined || item.scope === scope)
    );
  },
  undownloadedCount: (scope) => {
    const items = get().items;
    return items.filter(
      (item) => !item.downloaded && (scope === undefined || item.scope === scope)
    ).length;
  },
}));