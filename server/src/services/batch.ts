import archiver from "archiver";
import fs from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { BatchFileJob, FishTTSParams, VoiceBinding } from "@voxweaver/shared";
import { buildBatchZipEntries } from "@voxweaver/shared";
import { config, resolveAllowedFishModel } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { batchDir } from "./audio-storage.js";
import { newId, writeFileSafe } from "../storage/filesystem.js";
import { loadInstantCloneReferences, synthesizeTTS } from "./fish.js";

export async function generateBatchZip(params: {
  jobs: BatchFileJob[];
  global_voice_binding?: VoiceBinding;
  per_file_voice_bindings?: Record<string, VoiceBinding>;
  fish_params: FishTTSParams;
  output_format?: "mp3" | "wav" | "opus";
  fish_model?: string;
}): Promise<{ zipPath: string; downloadId: string; manifest: Record<string, unknown> }> {
  const { jobs, global_voice_binding, per_file_voice_bindings, fish_params, output_format, fish_model } = params;
  const resolvedModel = resolveAllowedFishModel(fish_model);
  const batchId = newId("batch");
  const workDir = batchDir(batchId);
  await mkdir(workDir, { recursive: true });
  const updatedJobs: BatchFileJob[] = [];
  const generatedAudio = new Map<number, { path: string; ext: string }>();
  const resolvedFormat = fish_params.format ?? output_format ?? "mp3";

  const results = await mapWithConcurrency(jobs, config.maxParallelTts, async (job, index) => {
    const updated: BatchFileJob = {
      ...job,
      audio_path: undefined,
      optimized_text_path: undefined,
      error: undefined,
    };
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
        { ...fish_params, format: resolvedFormat, text },
        references,
        { persist: false, fishModel: resolvedModel }
      );
      const fileIndex = String(index + 1).padStart(3, "0");
      const audioPath = path.join(workDir, `file-${fileIndex}`, `audio.${resolvedFormat}`);
      await mkdir(path.dirname(audioPath), { recursive: true });
      await writeFileSafe(audioPath, result.audio);
      updated.tts_status = "success";
      updated.audio_path = audioPath;
      generatedAudio.set(index, { path: audioPath, ext: resolvedFormat });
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
    fish_model: resolvedModel,
    output_format: resolvedFormat,
    files: updatedJobs.map((j, i) => {
      const generated = generatedAudio.get(i);
      return {
        index: i + 1,
        file_id: j.file_id,
        filename: j.filename,
        tts_status: j.tts_status,
        audio: generated ? `file-${String(i + 1).padStart(3, "0")}/audio.${generated.ext}` : null,
        error: j.error ?? null,
      };
    }),
  };

  const zipPath = path.join(workDir, "batch-output.zip");
  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);
    archive.pipe(output);

    archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });

    for (let i = 0; i < zipEntries.length; i++) {
      const entry = zipEntries[i];
      const generated = generatedAudio.get(i);
      for (const [name, content] of Object.entries(entry.files)) {
        archive.append(content, { name: `${entry.folder}/${name}` });
      }
      if (generated) {
        archive.file(generated.path, { name: `${entry.folder}/audio.${generated.ext}` });
      }
    }

    archive.finalize();
  });

  await writeFileSafe(path.join(workDir, "manifest.json"), JSON.stringify(manifest, null, 2));

  return { zipPath, downloadId: batchId, manifest };
}