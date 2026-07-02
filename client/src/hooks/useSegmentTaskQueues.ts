import { useCallback, useState } from "react";
import type { SegmentGenerationTask } from "@voxweaver/shared";

export type TaskWithDownload = SegmentGenerationTask & { audio_download_path?: string };

function mergeTasksBySegment(existing: TaskWithDownload[], incoming: TaskWithDownload[]): TaskWithDownload[] {
  const map = new Map(existing.map((t) => [t.segment_id, t]));
  for (const task of incoming) map.set(task.segment_id, task);
  return Array.from(map.values()).sort((a, b) => a.segment_id.localeCompare(b.segment_id));
}

export function useSegmentTaskQueues() {
  const [previewTasks, setPreviewTasks] = useState<TaskWithDownload[]>([]);
  const [finalTasks, setFinalTasks] = useState<TaskWithDownload[]>([]);

  const upsertTasks = useCallback((mode: "preview" | "final", incoming: TaskWithDownload[]) => {
    if (mode === "preview") {
      setPreviewTasks((prev) => mergeTasksBySegment(prev, incoming));
    } else {
      setFinalTasks((prev) => mergeTasksBySegment(prev, incoming));
    }
  }, []);

  const resetQueues = useCallback(() => {
    setPreviewTasks([]);
    setFinalTasks([]);
  }, []);

  return { previewTasks, finalTasks, upsertTasks, resetQueues };
}