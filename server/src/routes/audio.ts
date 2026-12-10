import { Router } from "express";
import { z } from "zod";
import { resolveDownloadFile } from "../services/audio-storage.js";
import { mergeAudioFiles } from "../services/ffmpeg.js";
import { AppError } from "../utils/errors.js";
import { assertSafeId } from "../utils/path-security.js";

const studioFileSchema = z.object({
  project_id: z.string().min(1),
  relative_path: z.string().min(1),
});

const mergeSchema = z.object({
  download_ids: z.array(z.string().min(1)).optional(),
  studio_files: z.array(studioFileSchema).optional(),
  pauses: z
    .array(
      z.object({
        after_download_id: z.string().optional(),
        after_studio_file: studioFileSchema.optional(),
        pause_ms: z.number().int().nonnegative(),
      })
    )
    .optional(),
  output_format: z.enum(["mp3", "wav", "opus"]),
});

function resolveStudioFile(projectId: string, relativePath: string): string {
  assertSafeId(projectId, "project_id");
  const parts = relativePath.split("/").filter(Boolean);
  const filePath = resolveDownloadFile(projectId, ...parts);
  if (!filePath) throw new AppError("Studio audio file not found", 404);
  return filePath;
}

function resolveMergeItem(
  downloadId?: string,
  studioFile?: z.infer<typeof studioFileSchema>
): string {
  if (downloadId) {
    assertSafeId(downloadId, "download_id");
    const filePath = resolveDownloadFile(downloadId);
    if (!filePath) throw new AppError(`Audio not found for download_id: ${downloadId}`, 404);
    return filePath;
  }
  if (studioFile) {
    return resolveStudioFile(studioFile.project_id, studioFile.relative_path);
  }
  throw new AppError("Merge item must specify download_id or studio_file", 400);
}

export const audioRouter = Router();

audioRouter.post("/merge", async (req, res, next) => {
  try {
    const body = mergeSchema.parse(req.body);
    const downloadIds = body.download_ids ?? [];
    const studioFiles = body.studio_files ?? [];

    if (!downloadIds.length && !studioFiles.length) {
      throw new AppError("No audio items to merge", 400);
    }

    const audioPaths: string[] = [
      ...downloadIds.map((id) => resolveMergeItem(id)),
      ...studioFiles.map((f) => resolveStudioFile(f.project_id, f.relative_path)),
    ];

    const pauseMap = new Map<string, number>();
    for (const pause of body.pauses ?? []) {
      const keyPath = pause.after_download_id
        ? resolveMergeItem(pause.after_download_id)
        : pause.after_studio_file
          ? resolveStudioFile(pause.after_studio_file.project_id, pause.after_studio_file.relative_path)
          : null;
      if (!keyPath) {
        throw new AppError("Pause must reference after_download_id or after_studio_file", 400);
      }
      pauseMap.set(keyPath, (pauseMap.get(keyPath) ?? 0) + pause.pause_ms);
    }

    const pauses = [...pauseMap.entries()].map(([after_audio_path, pause_ms]) => ({
      after_audio_path,
      pause_ms,
    }));

    const result = await mergeAudioFiles({
      audio_paths: audioPaths,
      pauses,
      output_format: body.output_format,
    });

    res.json({
      download_id: result.downloadId,
    });
  } catch (error) {
    next(error);
  }
});