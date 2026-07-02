import path from "node:path";
import type { VoiceRegistryEntry } from "@voxweaver/shared";
import { config } from "../config.js";
import { listJsonFiles, newId, readJsonFile, writeJsonFile } from "../storage/filesystem.js";
import { getVoice } from "./fish.js";

const registryDir = () => path.join(config.outputDir, "voice-registry");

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

/** Keep the newest entry per role_id; remove older duplicates from disk. */
async function dedupeRoleEntries(items: VoiceRegistryEntry[]): Promise<VoiceRegistryEntry[]> {
  const latestByRole = new Map<string, VoiceRegistryEntry>();
  for (const item of items) {
    if (!item.role_id) continue;
    const prev = latestByRole.get(item.role_id);
    if (!prev || item.created_at > prev.created_at) latestByRole.set(item.role_id, item);
  }

  const keepIds = new Set<string>();
  for (const item of items) {
    if (!item.role_id) {
      keepIds.add(item.id);
      continue;
    }
    if (latestByRole.get(item.role_id)?.id === item.id) keepIds.add(item.id);
  }

  await Promise.all(
    items
      .filter((item) => !keepIds.has(item.id))
      .map((item) => deleteVoiceRegistryEntry(item.id))
  );

  return sortByCreatedDesc(items.filter((item) => keepIds.has(item.id)));
}

export async function saveVoiceRegistryEntry(
  partial: Omit<VoiceRegistryEntry, "id" | "created_at"> & { id?: string }
): Promise<VoiceRegistryEntry> {
  if (partial.role_id) {
    const existing = await listJsonFiles<VoiceRegistryEntry>(registryDir());
    const match = existing
      .filter((item) => item.role_id === partial.role_id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (match) {
      const updated: VoiceRegistryEntry = {
        ...match,
        ...partial,
        id: match.id,
        created_at: match.created_at,
      };
      await writeJsonFile(path.join(registryDir(), `${updated.id}.json`), updated);
      if (updated.model_id) {
        voiceStateCache.set(updated.model_id, {
          state: updated.state,
          title: updated.title,
          fetchedAt: Date.now(),
        });
      }
      return updated;
    }
  }

  const entry: VoiceRegistryEntry = {
    ...partial,
    id: partial.id ?? newId("vreg"),
    created_at: new Date().toISOString(),
  };
  await writeJsonFile(path.join(registryDir(), `${entry.id}.json`), entry);
  if (entry.model_id) {
    voiceStateCache.set(entry.model_id, {
      state: entry.state,
      title: entry.title,
      fetchedAt: Date.now(),
    });
  }
  return entry;
}

export async function listVoiceRegistry(enrichState = false): Promise<VoiceRegistryEntry[]> {
  const items = await dedupeRoleEntries(await listJsonFiles<VoiceRegistryEntry>(registryDir()));
  if (!enrichState) return items;

  return Promise.all(
    items.map(async (item) => {
      if (!needsStateRefresh(item.state)) return item;
      try {
        const fish = await fetchVoiceState(item.model_id);
        return {
          ...item,
          state: fish.state ?? item.state,
          title: item.title || fish.title || item.model_id,
        };
      } catch {
        return item;
      }
    })
  );
}

export async function getVoiceRegistryEntry(id: string): Promise<VoiceRegistryEntry | null> {
  return readJsonFile<VoiceRegistryEntry>(path.join(registryDir(), `${id}.json`));
}

export async function deleteVoiceRegistryEntry(id: string): Promise<boolean> {
  const filePath = path.join(registryDir(), `${id}.json`);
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