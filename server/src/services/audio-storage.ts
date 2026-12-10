import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { newId, writeFileSafe } from "../storage/filesystem.js";
import { assertSafeId, downloadRootsForId, resolveWithinRoot } from "../utils/path-security.js";

const AUDIO_EXT = /\.(mp3|wav|opus|pcm|zip)$/i;

export function ephemeralDir(downloadId: string): string {
  return path.join(config.tempDir, "ephemeral", downloadId);
}

export function studioProjectDir(projectId: string): string {
  return path.join(config.tempDir, "studio", projectId);
}

export function batchDir(batchId: string): string {
  return path.join(config.tempDir, "batch", batchId);
}

export async function saveEphemeralAudio(
  audio: Buffer,
  ext = "mp3"
): Promise<{ downloadId: string; savedPath: string }> {
  const downloadId = newId("audio");
  const savedPath = path.join(ephemeralDir(downloadId), `audio.${ext}`);
  await writeFileSafe(savedPath, audio);
  return { downloadId, savedPath };
}

function firstAudioInDir(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir);
  const file = entries.find((name) => AUDIO_EXT.test(name));
  return file ? path.join(dir, file) : null;
}

/** Resolve a downloadable file: ephemeral → studio → batch → legacy outputs. */
export function resolveDownloadFile(id: string, ...relativeParts: string[]): string | null {
  try {
    assertSafeId(id);
  } catch {
    return null;
  }

  const roots = downloadRootsForId(id);

  if (relativeParts.length) {
    for (const root of roots) {
      const candidate = resolveWithinRoot(root, ...relativeParts);
      if (candidate) return candidate;
    }
    return null;
  }

  for (const root of roots) {
    const direct = firstAudioInDir(root);
    if (direct) return direct;
    if (fs.existsSync(root)) {
      for (const name of fs.readdirSync(root)) {
        const sub = path.join(root, name);
        if (fs.statSync(sub).isFile() && AUDIO_EXT.test(name)) return sub;
      }
    }
  }
  return null;
}