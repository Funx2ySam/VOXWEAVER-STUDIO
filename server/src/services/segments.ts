import path from "node:path";
import type { AiOptimizedProject, FishTTSParams, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import {
  buildMergePlan,
  buildSegmentGenerationTasks,
  sortSegments,
} from "@voxweaver/shared";
import { config } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { newId, outputPath, writeFileSafe } from "../storage/filesystem.js";
import { mergeAudioFiles } from "./ffmpeg.js";
import { synthesizeTTS } from "./fish.js";

export async function generateSegments(params: {
  project: AiOptimizedProject;
  role_voice_bindings: Record<string, VoiceBinding>;
  default_fish_params: FishTTSParams;
  mode: "preview" | "final";
  segment_ids?: string[];
}): Promise<{
  tasks: ReturnType<typeof buildSegmentGenerationTasks>;
  merged?: { mergedPath: string; downloadId: string };
  projectId: string;
}> {
  const projectId = newId("studio");
  const segmentDir = outputPath(projectId, "segments");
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
      const result = await synthesizeTTS(
        task.tts_text,
        task.voice_binding,
        task.fish_params
      );
      const segPath = path.join(
        segmentDir,
        `${String(params.project.segments.find((s) => s.segment_id === task.segment_id)?.order ?? 0).padStart(3, "0")}-${task.role_id}.mp3`
      );
      await writeFileSafe(segPath, result.audio);
      updated.status = "success";
      updated.audio_path = segPath;
    } catch (error) {
      updated.status = "failed";
      updated.error = error instanceof Error ? error.message : String(error);
    }
    return updated;
  });

  let merged: { mergedPath: string; downloadId: string } | undefined;
  if (params.mode === "final") {
    const audioBySegmentId: Record<string, string> = {};
    for (const task of completed) {
      if (task.audio_path) audioBySegmentId[task.segment_id] = task.audio_path;
    }
    const plan = buildMergePlan(sortSegments(params.project.segments), audioBySegmentId);
    const audioPaths = plan.filter((p) => p.type === "audio").map((p) => p.path);
    const pauses = plan
      .filter((p) => p.type === "silence")
      .map((p, idx) => {
        const prevAudio = plan.slice(0, idx).reverse().find((x) => x.type === "audio");
        return prevAudio && prevAudio.type === "audio"
          ? { after_audio_path: prevAudio.path, pause_ms: p.pause_ms }
          : null;
      })
      .filter(Boolean) as { after_audio_path: string; pause_ms: number }[];

    merged = await mergeAudioFiles({
      audio_paths: audioPaths,
      pauses,
      output_format: "mp3",
    });
  }

  return { tasks: completed, merged, projectId };
}