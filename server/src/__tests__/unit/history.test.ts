import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { config } from "../../config.js";
import { ensureDirs, writeJsonFile } from "../../storage/filesystem.js";
import {
  listHistory,
  MAX_HISTORY_ITEMS,
  saveHistoryItem,
} from "../../services/history.js";

const historyDir = () => path.join(config.outputDir, "history");

describe("history service", () => {
  beforeEach(async () => {
    await ensureDirs();
    const files = await fs.readdir(historyDir()).catch(() => []);
    await Promise.all(files.map((file) => fs.unlink(path.join(historyDir(), file))));
  });

  afterEach(async () => {
    const files = await fs.readdir(historyDir()).catch(() => []);
    await Promise.all(files.map((file) => fs.unlink(path.join(historyDir(), file))));
  });

  it("keeps only the most recent history items", async () => {
    for (let i = 0; i < MAX_HISTORY_ITEMS + 5; i++) {
      await writeJsonFile(path.join(historyDir(), `history_${i}.json`), {
        id: `history_${i}`,
        created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        mode: "single",
        title: `Item ${i}`,
        fish_params: { text: "hi" },
        voice_bindings: {},
        outputs: { audio_files: [] },
      });
    }

    const items = await listHistory();
    expect(items).toHaveLength(MAX_HISTORY_ITEMS);
    expect(items[0].id).toBe(`history_${MAX_HISTORY_ITEMS + 4}`);
  });

  it("prunes older entries after saving a new one", async () => {
    for (let i = 0; i < MAX_HISTORY_ITEMS; i++) {
      await writeJsonFile(path.join(historyDir(), `history_old_${i}.json`), {
        id: `history_old_${i}`,
        created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        mode: "single",
        title: `Old ${i}`,
        fish_params: { text: "hi" },
        voice_bindings: {},
        outputs: { audio_files: [] },
      });
    }

    await saveHistoryItem({
      mode: "single",
      title: "Newest",
      fish_params: { text: "new" },
      voice_bindings: {},
      outputs: { audio_files: [] },
    });

    const items = await listHistory();
    expect(items).toHaveLength(MAX_HISTORY_ITEMS);
    expect(items[0].title).toBe("Newest");
    const files = await fs.readdir(historyDir());
    expect(files).toHaveLength(MAX_HISTORY_ITEMS);
  });
});