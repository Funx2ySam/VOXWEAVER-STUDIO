import fs from "node:fs/promises";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config.js";

export async function ensureDirs(): Promise<void> {
  await Promise.all([
    fs.mkdir(config.outputDir, { recursive: true }),
    fs.mkdir(config.uploadDir, { recursive: true }),
    fs.mkdir(config.tempDir, { recursive: true }),
    fs.mkdir(path.join(config.outputDir, "history"), { recursive: true }),
    fs.mkdir(path.join(config.outputDir, "settings"), { recursive: true }),
    fs.mkdir(path.join(config.outputDir, "voice-registry"), { recursive: true }),
    fs.mkdir(path.join(config.outputDir, "upload-registry"), { recursive: true }),
    fs.mkdir(path.join(config.tempDir, "ephemeral"), { recursive: true }),
    fs.mkdir(path.join(config.tempDir, "studio"), { recursive: true }),
    fs.mkdir(path.join(config.tempDir, "batch"), { recursive: true }),
  ]);
}

export function newId(prefix = "item"): string {
  return `${prefix}_${uuidv4()}`;
}

export function outputPath(...parts: string[]): string {
  return path.join(config.outputDir, ...parts);
}

export async function writeFileSafe(filePath: string, data: string | Buffer, mode?: number): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${uuidv4()}.tmp`);
  try {
    await fs.writeFile(tmpPath, data, { mode });
    await fs.rename(tmpPath, filePath);
  } catch (error) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

export async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeJsonFile(filePath: string, data: unknown, mode?: number): Promise<void> {
  await writeFileSafe(filePath, JSON.stringify(data, null, 2), mode);
}

export async function listJsonFiles<T>(dir: string): Promise<T[]> {
  try {
    const entries = await fs.readdir(dir);
    const items: T[] = [];
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      const item = await readJsonFile<T>(path.join(dir, entry));
      if (item) items.push(item);
    }
    return items;
  } catch {
    return [];
  }
}
