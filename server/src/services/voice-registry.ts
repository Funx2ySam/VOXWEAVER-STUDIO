import path from "node:path";
import type { VoiceRegistryEntry } from "@voxweaver/shared";
import { config } from "../config.js";
import { listJsonFiles, newId, readJsonFile, writeJsonFile } from "../storage/filesystem.js";
import { assertSafeId } from "../utils/path-security.js";
import { getVoice } from "./fish.js";

const registryDir = () => path.join(config.outputDir, "voice-registry");

function registryEntryPath(id: string): string {
  assertSafeId(id, "registry entry id");
  return path.join(registryDir(), `${id}.json`);
}

const VOICE_STATE_CACHE_TTL_MS = 60_000;
const voiceStateCache = new Map<
  string,
  { state?: string; title?: string; fetchedAt: number }
>();

function needsStateRefresh(state?: string): boolean {
  return !state || state === "created" || state === "training";
}

async function fetchVoiceState(modelId: string): Promise<{ state?: string; title?: string }> {
  const cached = voiceStateCache.get(modelId);
  if (cached && Date.now() - cached.fetchedAt < VOICE_STATE_CACHE_TTL_MS) {
    return cached;
  }
  const fish = (await getVoice(modelId)) as { state?: string; title?: string };
  const entry = { state: fish.state, title: fish.title, fetchedAt: Date.now() };
  voiceStateCache.set(modelId, entry);
  return entry;
}

function sortByCreatedDesc(items: VoiceRegistryEntry[]): VoiceRegistryEntry[] {
  return [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function saveVoiceRegistryEntry(
  partial: Omit<VoiceRegistryEntry, "id" | "created_at"> & { id?: string }
): Promise<VoiceRegistryEntry> {
  if (partial.model_id) {
    const existing = await listJsonFiles<VoiceRegistryEntry>(registryDir());
    const match = existing
      .filter((item) => item.model_id === partial.model_id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (match) {
      const updated: VoiceRegistryEntry = {
        ...match,
        ...partial,
        id: match.id,
        created_at: match.created_at,
      };
      await writeJsonFile(registryEntryPath(updated.id), updated);
      if (!needsStateRefresh(updated.state)) {
        voiceStateCache.set(updated.model_id, {
          state: updated.state,
          title: updated.title,
          fetchedAt: Date.now(),
        });
      } else {
        voiceStateCache.delete(updated.model_id);
      }
      return updated;
    }
  }

  const entry: VoiceRegistryEntry = {
    ...partial,
    id: partial.id ?? newId("vreg"),
    created_at: new Date().toISOString(),
  };
  await writeJsonFile(registryEntryPath(entry.id), entry);
  if (entry.model_id && !needsStateRefresh(entry.state)) {
    voiceStateCache.set(entry.model_id, {
      state: entry.state,
      title: entry.title,
      fetchedAt: Date.now(),
    });
  } else if (entry.model_id) {
    voiceStateCache.delete(entry.model_id);
  }
  return entry;
}

export async function listVoiceRegistry(enrichState = false): Promise<VoiceRegistryEntry[]> {
  const items = sortByCreatedDesc(await listJsonFiles<VoiceRegistryEntry>(registryDir()));
  if (!enrichState) return items;

  return Promise.all(
    items.map(async (item) => {
      if (!needsStateRefresh(item.state)) return item;
      try {
        const fish = await fetchVoiceState(item.model_id);
        const nextState = fish.state ?? item.state;
        const nextTitle = item.title || fish.title || item.model_id;
        const updated: VoiceRegistryEntry = {
          ...item,
          state: nextState,
          title: nextTitle,
        };
        if (nextState !== item.state || nextTitle !== item.title) {
          await writeJsonFile(registryEntryPath(updated.id), updated).catch(() => undefined);
        }
        return updated;
      } catch {
        return item;
      }
    })
  );
}

export async function getVoiceRegistryEntry(id: string): Promise<VoiceRegistryEntry | null> {
  return readJsonFile<VoiceRegistryEntry>(registryEntryPath(id));
}

export async function deleteVoiceRegistryEntry(id: string): Promise<boolean> {
  const filePath = registryEntryPath(id);
  try {
    const entry = await getVoiceRegistryEntry(id);
    if (!entry) return false;
    if (entry.model_id) voiceStateCache.delete(entry.model_id);
    const { unlink } = await import("node:fs/promises");
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
}