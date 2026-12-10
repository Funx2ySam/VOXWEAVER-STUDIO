import path from "node:path";
import type { HistoryItem } from "@voxweaver/shared";
import { config } from "../config.js";
import { listJsonFiles, newId, readJsonFile, writeJsonFile } from "../storage/filesystem.js";
import { assertSafeId } from "../utils/path-security.js";

const historyDir = () => path.join(config.outputDir, "history");
export const MAX_HISTORY_ITEMS = 50;

function historyEntryPath(id: string): string {
  assertSafeId(id, "history id");
  return path.join(historyDir(), `${id}.json`);
}

async function pruneHistory(limit = MAX_HISTORY_ITEMS): Promise<void> {
  const items = await listJsonFiles<HistoryItem>(historyDir());
  const sorted = items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const stale = sorted.slice(limit);
  if (!stale.length) return;
  const { unlink } = await import("node:fs/promises");
  await Promise.all(
    stale.map((item) => unlink(path.join(historyDir(), `${item.id}.json`)).catch(() => undefined))
  );
}

export async function saveHistoryItem(
  partial: Omit<HistoryItem, "id" | "created_at"> & { id?: string }
): Promise<HistoryItem> {
  const item: HistoryItem = {
    ...partial,
    id: partial.id ?? newId("history"),
    created_at: new Date().toISOString(),
  };
  await writeJsonFile(historyEntryPath(item.id), item);
  await pruneHistory();
  return item;
}

export async function listHistory(): Promise<HistoryItem[]> {
  await pruneHistory();
  const items = await listJsonFiles<HistoryItem>(historyDir());
  return items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, MAX_HISTORY_ITEMS);
}

export async function getHistoryItem(id: string): Promise<HistoryItem | null> {
  return readJsonFile<HistoryItem>(historyEntryPath(id));
}

export async function deleteHistoryItem(id: string): Promise<boolean> {
  const filePath = historyEntryPath(id);
  try {
    const { unlink } = await import("node:fs/promises");
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
}