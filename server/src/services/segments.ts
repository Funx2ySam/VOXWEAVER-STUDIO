import archiver from "archiver";
import crypto from "node:crypto";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import type {
  AiOptimizedProject,
  FishModelId,
  FishTTSParams,
  SegmentGenerationTask,
  VoiceBinding,
} from "@voxweaver/shared";
import {
  buildMergePlan,
  buildNativeDialoguePayload,
  buildOptimizedScript,
  buildSegmentGenerationTasks,
  buildSegmentsCsv,
  sortSegments,
} from "@voxweaver/shared";
import { config, resolveAllowedFishModel } from "../config.js";
import { mapWithConcurrency } from "../utils/concurrency.js";
import { AppError } from "../utils/errors.js";
import {
  assertSafeId,
  isPathUnderRoot,
  resolveWithinRoot,
  sanitizeFilenameSegment,
} from "../utils/path-security.js";
import { studioProjectDir } from "./audio-storage.js";
import { newId, readJsonFile, writeFileSafe, writeJsonFile } from "../storage/filesystem.js";
import { mergeAudioFiles, type MergeSequenceItem } from "./ffmpeg.js";
import { loadInstantCloneReferences, synthesizeNativeDialogue, synthesizeTTS } from "./fish.js";

type SegmentArtifactRecord = {
  filename: string;
  fingerprint: string;
  mode: "preview" | "final";
  fish_model?: FishModelId;
  updated_at: string;
};

type SegmentArtifactManifest = {
  segments: Record<string, SegmentArtifactRecord>;
};

const projectLocks = new Map<string, Promise<unknown>>();

async function withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const prev = projectLocks.get(projectId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = prev.catch(() => undefined).then(() => current);
  projectLocks.set(projectId, tail);

  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (projectLocks.get(projectId) === tail) {
      projectLocks.delete(projectId);
    }
  }
}

function fingerprintTask(task: SegmentGenerationTask, fishModel: FishModelId): string {
  const payload = JSON.stringify({
    role_id: task.role_id,
    tts_text: task.tts_text,
    voice_binding: task.voice_binding,
    fish_params: task.fish_params,
    fish_model: fishModel,
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function artifactManifestPath(projectDir: string): string {
  return path.join(projectDir, "segment-artifacts.json");
}

async function loadArtifactManifest(projectDir: string): Promise<SegmentArtifactManifest> {
  const data = await readJsonFile<SegmentArtifactManifest>(artifactManifestPath(projectDir));
  return data && typeof data.segments === "object" && data.segments !== null
    ? data
    : { segments: {} };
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
  fish_model?: string;
  role_fish_models?: Record<string, string>;
  synthesis_strategy?: "segmented" | "native_dialogue";
}): Promise<{
  tasks: Array<
    ReturnType<typeof buildSegmentGenerationTasks>[number] & {
      audio_download_path?: string;
    }
  >;
  merged?: { mergedPath: string; downloadId: string };
  projectId: string;
  exports?: StudioExports;
  merge_error?: string;
  fish_model: FishModelId;
  synthesis_strategy: "segmented" | "native_dialogue";
  native_dialogue_script?: string;
}> {
  if (params.project_id !== undefined) {
    assertSafeId(params.project_id, "project_id");
  }

  const projectModel = resolveAllowedFishModel(params.fish_model);
  const resolvedRoleModels: Record<string, FishModelId> = {};
  for (const [roleId, rawModel] of Object.entries(params.role_fish_models ?? {})) {
    if (rawModel && rawModel.trim()) {
      resolvedRoleModels[roleId] = resolveAllowedFishModel(rawModel);
    }
  }

  const strategy = params.synthesis_strategy ?? "segmented";
  const projectId = params.project_id ?? newId("studio");

  return withProjectLock(projectId, async () => {
    const projectDir = studioProjectDir(projectId);
    const segmentDir = path.join(projectDir, "segments");
    await fsPromises.mkdir(segmentDir, { recursive: true });

    if (strategy === "native_dialogue") {
      const mismatchedRole = Object.entries(resolvedRoleModels).find(
        ([, model]) => model !== projectModel
      );
      if (mismatchedRole) {
        throw new AppError(
          `Native multi-speaker dialogue requires a single model for all roles (role "${mismatchedRole[0]}" overrides "${mismatchedRole[1]}" instead of "${projectModel}")`,
          400
        );
      }

      let dialogue: ReturnType<typeof buildNativeDialoguePayload>;
      try {
        dialogue = buildNativeDialoguePayload(
          params.project,
          params.role_voice_bindings,
          projectModel
        );
      } catch (error) {
        throw new AppError(
          error instanceof Error ? error.message : "Invalid native dialogue setup",
          400
        );
      }

      const synthResult = await synthesizeNativeDialogue({
        text: dialogue.text,
        referenceIds: dialogue.reference_ids,
        fishParams: { ...params.default_fish_params, format: "mp3" },
        fishModel: projectModel,
        persist: false,
      });

      const projectMergedPath = path.join(projectDir, "merged.mp3");
      await writeFileSafe(projectMergedPath, synthResult.audio);

      const manifest = {
        project_id: projectId,
        title: params.project.title,
        created_at: new Date().toISOString(),
        fish_model: projectModel,
        synthesis_strategy: "native_dialogue" as const,
        speakers: dialogue.speakers,
        native_dialogue_script: dialogue.text,
        segments: sortSegments(params.project.segments).map((seg) => ({
          order: seg.order,
          role_id: seg.role_id,
          role_name: seg.role_name,
          text: seg.tts_text,
          fish_model: projectModel,
          audio_file: null,
          pause_after_ms: seg.pause_after_ms ?? 0,
        })),
        merged_audio: "merged.mp3",
      };

      const projectJsonPath = path.join(projectDir, "project.json");
      const optimizedScriptPath = path.join(projectDir, "optimized-script.txt");
      const segmentsCsvPath = path.join(projectDir, "segments.csv");
      const zipPath = path.join(projectDir, "all-segments.zip");

      await writeFileSafe(
        projectJsonPath,
        JSON.stringify({ ...manifest, project: params.project }, null, 2)
      );
      await writeFileSafe(optimizedScriptPath, dialogue.text);
      await writeFileSafe(segmentsCsvPath, buildSegmentsCsv(params.project.segments));

      await new Promise<void>((resolve, reject) => {
        const output = fs.createWriteStream(zipPath);
        const archive = archiver("zip", { zlib: { level: 9 } });
        output.on("close", () => resolve());
        output.on("error", reject);
        archive.on("error", reject);
        archive.pipe(output);
        archive.file(projectJsonPath, { name: "project.json" });
        archive.file(optimizedScriptPath, { name: "optimized-script.txt" });
        archive.file(segmentsCsvPath, { name: "segments.csv" });
        archive.file(projectMergedPath, { name: "merged.mp3" });
        archive.finalize();
      });

      return {
        tasks: [],
        merged: { mergedPath: projectMergedPath, downloadId: projectId },
        projectId,
        exports: {
          project_json: projectJsonPath,
          optimized_script: optimizedScriptPath,
          segments_csv: segmentsCsvPath,
          merged_mp3: projectMergedPath,
          all_segments_zip: zipPath,
        },
        fish_model: projectModel,
        synthesis_strategy: "native_dialogue" as const,
        native_dialogue_script: dialogue.text,
      };
    }

    const resolveRoleModel = (roleId: string): FishModelId =>
      resolvedRoleModels[roleId] ?? projectModel;

    const allProjectTasks = buildSegmentGenerationTasks(
      params.project,
      params.role_voice_bindings,
      params.default_fish_params,
      params.mode
    );
    const fingerprintBySegmentId = new Map<string, string>();
    for (const t of allProjectTasks) {
      fingerprintBySegmentId.set(t.segment_id, fingerprintTask(t, resolveRoleModel(t.role_id)));
    }

    const tasks = buildSegmentGenerationTasks(
      params.project,
      params.role_voice_bindings,
      params.default_fish_params,
      params.mode,
      params.segment_ids
    );

    const artifactManifest = await loadArtifactManifest(projectDir);

    const completed = await mapWithConcurrency(tasks, config.maxParallelTts, async (task) => {
      const taskModel = resolveRoleModel(task.role_id);
      const updated: SegmentGenerationTask & { audio_download_path?: string } = {
        ...task,
        fish_model: taskModel,
      };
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
          { persist: false, fishModel: taskModel }
        );
        const order = params.project.segments.find((s) => s.segment_id === task.segment_id)?.order ?? 0;
        const ext = task.fish_params.format ?? "mp3";
        const safeRole = sanitizeFilenameSegment(task.role_id, "role");
        const safeSeg = sanitizeFilenameSegment(task.segment_id, "seg");
        const filename = `${String(Math.max(0, order)).padStart(3, "0")}-${safeRole}-${safeSeg}.${ext}`;
        const segPath = path.join(segmentDir, filename);
        if (!isPathUnderRoot(segPath, segmentDir)) {
          throw new AppError("Invalid segment output path", 400);
        }

        const prevRecord = artifactManifest.segments[task.segment_id];
        await writeFileSafe(segPath, result.audio);
        if (prevRecord && prevRecord.filename !== filename) {
          const prevPath = resolveWithinRoot(segmentDir, prevRecord.filename);
          if (prevPath) {
            await fsPromises.unlink(prevPath).catch(() => undefined);
          }
        }

        artifactManifest.segments[task.segment_id] = {
          filename,
          fingerprint: fingerprintBySegmentId.get(task.segment_id) ?? fingerprintTask(task, taskModel),
          mode: params.mode,
          fish_model: taskModel,
          updated_at: new Date().toISOString(),
        };

        updated.status = "success";
        updated.audio_path = segPath;
        updated.audio_download_path = `segments/${filename}`;
      } catch (error) {
        updated.status = "failed";
        updated.error = error instanceof Error ? error.message : String(error);
      }
      return updated;
    });

    await writeJsonFile(artifactManifestPath(projectDir), artifactManifest);

    let merged: { mergedPath: string; downloadId: string } | undefined;
    let exports: StudioExports | undefined;
    let merge_error: string | undefined;

    if (params.mode === "final") {
      const failedTasks = completed.filter((t) => t.status === "failed");
      if (failedTasks.length > 0) {
        merge_error = `Final merge skipped: ${failedTasks.length} segment(s) failed (${failedTasks
          .map((t) => t.segment_id)
          .join(", ")})`;
        return {
          tasks: completed,
          projectId,
          merge_error,
          fish_model: projectModel,
          synthesis_strategy: "segmented" as const,
        };
      }

      const audioBySegmentId: Record<string, string> = {};
      const missingSegments: string[] = [];

      for (const seg of sortSegments(params.project.segments)) {
        if (seg.segment_type === "pause" || !seg.tts_text.trim()) continue;
        const record = artifactManifest.segments[seg.segment_id];
        const expectedFingerprint = fingerprintBySegmentId.get(seg.segment_id);
        if (!record || (expectedFingerprint && record.fingerprint !== expectedFingerprint)) {
          missingSegments.push(seg.segment_id);
          continue;
        }
        const resolved = resolveWithinRoot(segmentDir, record.filename);
        if (!resolved) {
          missingSegments.push(seg.segment_id);
          continue;
        }
        audioBySegmentId[seg.segment_id] = resolved;
      }

      if (missingSegments.length > 0) {
        merge_error = `Final merge skipped: missing or outdated audio for segment(s): ${missingSegments.join(", ")}`;
        return {
          tasks: completed,
          projectId,
          merge_error,
          fish_model: projectModel,
          synthesis_strategy: "segmented" as const,
        };
      }

      const plan = buildMergePlan(sortSegments(params.project.segments), audioBySegmentId);
      const mergeItems: MergeSequenceItem[] = plan.map((item) =>
        item.type === "audio"
          ? { type: "audio", path: item.path }
          : { type: "silence", pause_ms: item.pause_ms }
      );

      const mergeResult = await mergeAudioFiles({
        items: mergeItems,
        output_format: "mp3",
        persist: false,
      });

      const projectMergedPath = path.join(projectDir, "merged.mp3");
      await writeFileSafe(projectMergedPath, mergeResult.audioBuffer);
      merged = { mergedPath: projectMergedPath, downloadId: projectId };

      const manifest = {
        project_id: projectId,
        title: params.project.title,
        created_at: new Date().toISOString(),
        fish_model: projectModel,
        synthesis_strategy: "segmented" as const,
        segments: sortSegments(params.project.segments).map((seg) => ({
          order: seg.order,
          role_id: seg.role_id,
          role_name: seg.role_name,
          text: seg.tts_text,
          fish_model: resolveRoleModel(seg.role_id),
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
        output.on("error", reject);
        archive.on("error", reject);
        archive.pipe(output);
        archive.file(projectJsonPath, { name: "project.json" });
        archive.file(optimizedScriptPath, { name: "optimized-script.txt" });
        archive.file(segmentsCsvPath, { name: "segments.csv" });
        archive.file(projectMergedPath, { name: "merged.mp3" });
        for (const seg of sortSegments(params.project.segments)) {
          const segAudioPath = audioBySegmentId[seg.segment_id];
          if (segAudioPath) {
            archive.file(segAudioPath, { name: `segments/${path.basename(segAudioPath)}` });
          }
        }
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

    return {
      tasks: completed,
      merged,
      projectId,
      exports,
      merge_error,
      fish_model: projectModel,
      synthesis_strategy: "segmented" as const,
    };
  });
}