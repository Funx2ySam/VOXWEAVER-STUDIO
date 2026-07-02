import archiver from "archiver";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import type { AiOptimizedProject, FishTTSParams, VoiceBinding } from "@voxweaver/shared";
import {
  buildMergePlan,
  buildOptimizedScript,
  buildPausesFromMergePlan,
  buildSegmentGenerationTasks,
  buildSegmentsCsv,
  sortSegments,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { studioProjectDir } from "./audio-storage.js";
import { newId, writeFileSafe } from "../storage/filesystem.js";
import { mergeAudioFiles } from "./ffmpeg.js";
import { loadInstantCloneReferences, synthesizeTTS } from "./fish.js";

async function loadExistingSegmentAudio(
  segmentDir: string,
  segments: AiOptimizedProject["segments"]
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  let files: string[] = [];
  try {
    files = await fsPromises.readdir(segmentDir);
  } catch {
    return map;
  }
  for (const seg of sortSegments(segments)) {
    const prefix = `${String(seg.order).padStart(3, "0")}-${seg.role_id}`;
    const match = files.find((f) => f.startsWith(prefix + "."));
    if (match) map[seg.segment_id] = path.join(segmentDir, match);
  }
  return map;
}

export type StudioExports = {
  project_json: string;
  optimized_script: string;
  segments_csv: string;
  merged_mp3: string;
  all_segments_zip: string;
};

export async function generateSegments(params: {
  project: AiOptimizedProject;
  role_voice_bindings: Record<string, VoiceBinding>;
  default_fish_params: FishTTSParams;
  mode: "preview" | "final";
  segment_ids?: string[];
  project_id?: string;
}): Promise<{
  tasks: Array<
    ReturnType<typeof buildSegmentGenerationTasks>[number] & {
      audio_download_path?: string;
    }
  >;
  merged?: { mergedPath: string; downloadId: string };
  projectId: string;
  exports?: StudioExports;
}> {
  const projectId = params.project_id ?? newId("studio");
  const projectDir = studioProjectDir(projectId);
  const segmentDir = path.join(projectDir, "segments");
  await fsPromises.mkdir(segmentDir, { recursive: true });

  const tasks = buildSegmentGenerationTasks(
    params.project,
    params.role_voice_bindings,
    params.default_fish_params,
    params.mode,
    params.segment_ids
  );

  const completed = await mapWithConcurrency(tasks, config.maxParallelTts, async (task) => {
    const updated = { ...task };
    try {
      const references =
        task.voice_binding.type === "instant_clone"
          ? await loadInstantCloneReferences(task.voice_binding)
          : undefined;
      const result = await synthesizeTTS(
        task.tts_text,
        task.voice_binding,
        task.fish_params,
        references,
        { persist: false }
      );
      const order = params.project.segments.find((s) => s.segment_id === task.segment_id)?.order ?? 0;
      const ext = task.fish_params.format ?? "mp3";
      const segPath = path.join(segmentDir, `${String(order).padStart(3, "0")}-${task.role_id}.${ext}`);
      await writeFileSafe(segPath, result.audio);
      updated.status = "success";
      updated.audio_path = segPath;
      (updated as { audio_download_path?: string }).audio_download_path = `segments/${path.basename(segPath)}`;
    } catch (error) {
      updated.status = "failed";
      updated.error = error instanceof Error ? error.message : String(error);
    }
    return updated;
  });

  let merged: { mergedPath: string; downloadId: string } | undefined;
  let exports: StudioExports | undefined;

  if (params.mode === "final") {
    const audioBySegmentId = await loadExistingSegmentAudio(segmentDir, params.project.segments);
    for (const task of completed) {
      if (task.audio_path) audioBySegmentId[task.segment_id] = task.audio_path;
    }
    const plan = buildMergePlan(sortSegments(params.project.segments), audioBySegmentId);
    const audioPaths = plan.filter((p) => p.type === "audio").map((p) => p.path);
    const pauses = buildPausesFromMergePlan(plan);

    const mergeResult = await mergeAudioFiles({
      audio_paths: audioPaths,
      pauses,
      output_format: "mp3",
    });

    const projectMergedPath = path.join(projectDir, "merged.mp3");
    await fsPromises.copyFile(mergeResult.mergedPath, projectMergedPath);
    merged = { mergedPath: projectMergedPath, downloadId: projectId };

    const manifest = {
      project_id: projectId,
      title: params.project.title,
      created_at: new Date().toISOString(),
      fish_model: config.fishTtsModel,
      segments: sortSegments(params.project.segments).map((seg) => ({
        order: seg.order,
        role_id: seg.role_id,
        role_name: seg.role_name,
        text: seg.tts_text,
        audio_file: audioBySegmentId[seg.segment_id]
          ? `segments/${path.basename(audioBySegmentId[seg.segment_id])}`
          : null,
        pause_after_ms: seg.pause_after_ms ?? 0,
      })),
      merged_audio: "merged.mp3",
    };

    const projectJsonPath = path.join(projectDir, "project.json");
    const optimizedScriptPath = path.join(projectDir, "optimized-script.txt");
    const segmentsCsvPath = path.join(projectDir, "segments.csv");
    const zipPath = path.join(projectDir, "all-segments.zip");

    await writeFileSafe(projectJsonPath, JSON.stringify({ ...manifest, project: params.project }, null, 2));
    await writeFileSafe(optimizedScriptPath, buildOptimizedScript(params.project.segments));
    await writeFileSafe(segmentsCsvPath, buildSegmentsCsv(params.project.segments));

    await new Promise<void>((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = archiver("zip", { zlib: { level: 9 } });
      output.on("close", () => resolve());
      archive.on("error", reject);
      archive.pipe(output);
      archive.file(projectJsonPath, { name: "project.json" });
      archive.file(optimizedScriptPath, { name: "optimized-script.txt" });
      archive.file(segmentsCsvPath, { name: "segments.csv" });
      archive.file(projectMergedPath, { name: "merged.mp3" });
      archive.directory(segmentDir, "segments");
      archive.finalize();
    });

    exports = {
      project_json: projectJsonPath,
      optimized_script: optimizedScriptPath,
      segments_csv: segmentsCsvPath,
      merged_mp3: projectMergedPath,
      all_segments_zip: zipPath,
    };
  }

  return { tasks: completed, merged, projectId, exports };
}