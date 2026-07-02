import archiver from "archiver";
import fs from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { BatchFileJob, FishTTSParams, VoiceBinding } from "@voxweaver/shared";
import { buildBatchZipEntries } from "@voxweaver/shared";
import { config } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { batchDir } from "./audio-storage.js";
import { newId, writeFileSafe } from "../storage/filesystem.js";
import { loadInstantCloneReferences, synthesizeTTS } from "./fish.js";

export async function generateBatchZip(params: {
  jobs: BatchFileJob[];
  global_voice_binding?: VoiceBinding;
  per_file_voice_bindings?: Record<string, VoiceBinding>;
  fish_params: FishTTSParams;
}): Promise<{ zipPath: string; downloadId: string; manifest: Record<string, unknown> }> {
  const { jobs, global_voice_binding, per_file_voice_bindings, fish_params } = params;
  const batchId = newId("batch");
  const workDir = batchDir(batchId);
  await mkdir(workDir, { recursive: true });
  const updatedJobs: BatchFileJob[] = [];

  const results = await mapWithConcurrency(jobs, config.maxParallelTts, async (job, index) => {
    const updated = { ...job };
    try {
      const binding =
        per_file_voice_bindings?.[job.file_id] ??
        (job.voice_binding.type !== "default" ? job.voice_binding : undefined) ??
        global_voice_binding ??
        job.voice_binding;

      const text =
        job.optimized_project?.segments.map((s) => s.tts_text).join("\n\n") ??
        job.original_text;

      const references =
        binding.type === "instant_clone" ? await loadInstantCloneReferences(binding) : undefined;
      const result = await synthesizeTTS(
        text,
        binding,
        { ...fish_params, text },
        references,
        { persist: false }
      );
      const fileIndex = String(index + 1).padStart(3, "0");
      const audioPath = path.join(workDir, `file-${fileIndex}`, `audio.${fish_params.format ?? "mp3"}`);
      await mkdir(path.dirname(audioPath), { recursive: true });
      await writeFileSafe(audioPath, result.audio);
      updated.tts_status = "success";
      updated.audio_path = audioPath;
    } catch (error) {
      updated.tts_status = "failed";
      updated.error = error instanceof Error ? error.message : String(error);
    }
    return updated;
  });

  updatedJobs.push(...results);

  const zipEntries = buildBatchZipEntries(updatedJobs);
  const manifest = {
    batch_id: batchId,
    created_at: new Date().toISOString(),
    fish_model: config.fishTtsModel,
    files: updatedJobs.map((j, i) => ({
      index: i + 1,
      file_id: j.file_id,
      filename: j.filename,
      tts_status: j.tts_status,
      audio: j.audio_path ? `file-${String(i + 1).padStart(3, "0")}/audio.mp3` : null,
    })),
  };

  const zipPath = path.join(workDir, "batch-output.zip");
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolve());
    archive.on("error", reject);
    archive.pipe(output);

    archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });

    for (let i = 0; i < zipEntries.length; i++) {
      const entry = zipEntries[i];
      const job = updatedJobs[i];
      for (const [name, content] of Object.entries(entry.files)) {
        archive.append(content, { name: `${entry.folder}/${name}` });
      }
      if (job.audio_path) {
        archive.file(job.audio_path, { name: `${entry.folder}/audio.mp3` });
      }
    }

    archive.finalize();
  });

  await writeFileSafe(path.join(workDir, "manifest.json"), JSON.stringify(manifest, null, 2));

  return { zipPath, downloadId: batchId, manifest };
}