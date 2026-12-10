import { applyRoleStyleToTts } from "./role-style.js";
import type { AiOptimizedProject, AiSegment, MergePlanItem, SegmentGenerationTask } from "./types.js";

export function sortSegments(segments: AiSegment[]): AiSegment[] {
  return [...segments].sort((a, b) => a.order - b.order);
}

export function buildMergePlan(
  segments: AiSegment[],
  audioBySegmentId: Record<string, string>
): MergePlanItem[] {
  const sorted = sortSegments(segments);
  const plan: MergePlanItem[] = [];

  for (const segment of sorted) {
    const audioPath = audioBySegmentId[segment.segment_id];
    if (audioPath) {
      plan.push({ type: "audio", path: audioPath, segment_id: segment.segment_id });
    }
    const pauseMs = segment.pause_after_ms ?? 0;
    if (pauseMs > 0) {
      plan.push({
        type: "silence",
        pause_ms: pauseMs,
        segment_id: segment.segment_id,
      });
    }
  }

  return plan;
}

export function buildPausesFromMergePlan(
  plan: MergePlanItem[]
): { after_audio_path: string; pause_ms: number }[] {
  const pauses: { after_audio_path: string; pause_ms: number }[] = [];
  for (let i = 0; i < plan.length; i++) {
    const item = plan[i];
    if (item.type !== "silence") continue;
    for (let j = i - 1; j >= 0; j--) {
      const prev = plan[j];
      if (prev.type === "audio") {
        pauses.push({ after_audio_path: prev.path, pause_ms: item.pause_ms });
        break;
      }
    }
  }
  return pauses;
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSegmentsCsv(segments: AiSegment[]): string {
  const header = "order,segment_id,role_id,role_name,tts_text,pause_after_ms";
  const rows = sortSegments(segments).map((s) =>
    [
      csvEscape(s.order),
      csvEscape(s.segment_id),
      csvEscape(s.role_id),
      csvEscape(s.role_name),
      csvEscape(s.tts_text),
      csvEscape(s.pause_after_ms ?? 0),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

export function buildOptimizedScript(segments: AiSegment[]): string {
  return sortSegments(segments)
    .map((s) => `[${s.role_name}] ${s.tts_text}`)
    .join("\n\n");
}

export function buildSegmentGenerationTasks(
  project: AiOptimizedProject,
  roleVoiceBindings: Record<string, import("./types.js").VoiceBinding>,
  defaultFishParams: import("./types.js").FishTTSParams,
  mode: "preview" | "final",
  segmentIds?: string[]
): SegmentGenerationTask[] {
  const sorted = sortSegments(project.segments);
  const filter = segmentIds ? new Set(segmentIds) : null;

  return sorted
    .filter((s) => !filter || filter.has(s.segment_id))
    .map((segment) => {
      const roleBinding =
        roleVoiceBindings[segment.role_id] ??
        project.roles.find((r) => r.role_id === segment.role_id)?.voice_binding ?? {
          type: "default" as const,
          label: "Default Fish Voice" as const,
        };

      const role = project.roles.find((r) => r.role_id === segment.role_id);
      const styledTtsText = applyRoleStyleToTts(segment.tts_text, role?.suggested_voice_style);

      const fishParams = {
        ...defaultFishParams,
        ...(role?.default_fish_params ?? {}),
        ...segment.fish_params,
        text: styledTtsText,
      };

      return {
        task_id: `${mode}_${segment.segment_id}`,
        mode,
        segment_id: segment.segment_id,
        role_id: segment.role_id,
        tts_text: styledTtsText,
        voice_binding: roleBinding,
        fish_params: fishParams,
        status: "pending" as const,
      };
    });
}

export function buildBatchZipEntries(
  jobs: Array<{
    file_id: string;
    filename: string;
    original_text: string;
    optimized_project?: import("./types.js").AiOptimizedProject;
    audio_path?: string;
  }>
): Array<{ folder: string; files: Record<string, string | Buffer> }> {
  return jobs.map((job, index) => {
    const folder = `file-${String(index + 1).padStart(3, "0")}`;
    const optimizedText =
      job.optimized_project?.segments.map((s) => s.tts_text).join("\n\n") ?? job.original_text;
    const files: Record<string, string> = {
      "original.txt": job.original_text,
      "optimized.txt": optimizedText,
      "optimized.json": JSON.stringify(job.optimized_project ?? {}, null, 2),
    };
    return { folder, files };
  });
}