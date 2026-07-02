import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";
import { writeJsonFile, readJsonFile } from "../storage/filesystem.js";

const ALLOWED_EXTENSIONS = new Set([".wav", ".mp3", ".opus", ".m4a", ".ogg", ".flac", ".webm"]);

export type UploadRegistryEntry = {
  file_id: string;
  original_filename: string;
  stored_filename: string;
  created_at: string;
};

function registryDir(): string {
  return path.join(config.outputDir, "upload-registry");
}

function entryPath(fileId: string): string {
  return path.join(registryDir(), `${fileId}.json`);
}

export function safeAudioExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) return ext;
  return ".wav";
}

export async function registerUpload(
  storedFilename: string,
  fileId: string,
  originalFilename: string
): Promise<UploadRegistryEntry> {
  const entry: UploadRegistryEntry = {
    file_id: fileId,
    original_filename: originalFilename,
    stored_filename: storedFilename,
    created_at: new Date().toISOString(),
  };
  await writeJsonFile(entryPath(fileId), entry);
  return entry;
}

export async function getUploadEntry(fileId: string): Promise<UploadRegistryEntry | null> {
  return readJsonFile<UploadRegistryEntry>(entryPath(fileId));
}

export async function resolveUploadPath(fileId: string): Promise<string> {
  const entry = await getUploadEntry(fileId);
  if (entry) {
    const filePath = path.join(config.uploadDir, entry.stored_filename);
    try {
      await fs.access(filePath);
      return filePath;
    } catch {
      throw new AppError(`Reference audio not found for file_id: ${fileId}`, 404);
    }
  }

  // Exact legacy filename on disk (tests / pre-registry uploads) — no fuzzy match.
  const direct = path.join(config.uploadDir, fileId);
  try {
    await fs.access(direct);
    return direct;
  } catch {
    throw new AppError(`Reference audio not found for file_id: ${fileId}`, 404);
  }
}