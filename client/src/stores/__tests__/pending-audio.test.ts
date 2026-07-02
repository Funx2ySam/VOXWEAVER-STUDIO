import { beforeEach, describe, expect, it } from "vitest";
import { usePendingAudioStore } from "../pending-audio";

describe("usePendingAudioStore", () => {
  beforeEach(() => {
    usePendingAudioStore.setState({ items: [] });
  });

  it("only reports undownloaded items in the requested scope", () => {
    const store = usePendingAudioStore.getState();
    store.register("home-1", "home audio", "home");
    store.register("batch-1", "batch audio", "batch");

    expect(store.hasUndownloaded("home")).toBe(true);
    expect(store.hasUndownloaded("batch")).toBe(true);
    expect(store.hasUndownloaded("studio")).toBe(false);
  });

  it("replaceScope clears previous items on the same page", () => {
    const store = usePendingAudioStore.getState();
    store.register("home-1", "first", "home");
    store.register("home-2", "second", "home", { replaceScope: true });

    const next = usePendingAudioStore.getState();
    expect(next.items).toHaveLength(1);
    expect(next.items[0]?.key).toBe("home-2");
    expect(next.hasUndownloaded("home")).toBe(true);
  });

  it("markDownloaded keeps the item but stops blocking", () => {
    const store = usePendingAudioStore.getState();
    store.register("home-1", "audio", "home");
    store.markDownloaded("home-1");

    const next = usePendingAudioStore.getState();
    expect(next.items).toHaveLength(1);
    expect(next.items[0]?.downloaded).toBe(true);
    expect(next.hasUndownloaded("home")).toBe(false);
  });

  it("does not reset downloaded state when the same key is registered again", () => {
    const store = usePendingAudioStore.getState();
    store.register("studio:seg_001", "segment", "studio");
    store.markDownloaded("studio:seg_001");
    store.register("studio:seg_001", "segment", "studio");

    expect(store.hasUndownloaded("studio")).toBe(false);
  });

  it("reset marks an existing key as undownloaded again", () => {
    const store = usePendingAudioStore.getState();
    store.register("studio:seg_001", "segment", "studio");
    store.markDownloaded("studio:seg_001");
    store.register("studio:seg_001", "segment", "studio", { reset: true });

    expect(store.hasUndownloaded("studio")).toBe(true);
  });
});