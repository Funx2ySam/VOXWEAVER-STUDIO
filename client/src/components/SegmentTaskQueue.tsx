import type { SegmentGenerationTask } from "@voxweaver/shared";
import { downloadUrl } from "../utils/api";

type TaskWithDownload = SegmentGenerationTask & { audio_download_path?: string };

type Props = {
  title: string;
  tasks: TaskWithDownload[];
  projectId: string | null;
  onRegenerate?: (segmentId: string) => void;
};

export function SegmentTaskQueue({ title, tasks, projectId, onRegenerate }: Props) {
  if (!tasks.length) return null;

  return (
    <div className="card">
      <h3>{title}</h3>
      <table className="table">
        <thead>
          <tr>
            <th>Segment</th>
            <th>Role</th>
            <th>Status</th>
            <th>Preview</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const audioSrc =
              projectId && task.audio_download_path && task.status === "success"
                ? downloadUrl(projectId, task.audio_download_path)
                : null;
            return (
              <tr key={task.task_id}>
                <td>{task.segment_id}</td>
                <td>{task.role_id}</td>
                <td className={task.status === "failed" ? "status error" : "status"}>
                  {task.status}
                  {task.error ? ` — ${task.error}` : ""}
                </td>
                <td>{audioSrc ? <audio controls src={audioSrc} /> : "—"}</td>
                <td>
                  {audioSrc && (
                    <a className="btn secondary" href={audioSrc} download>
                      Download
                    </a>
                  )}
                  {onRegenerate && (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => onRegenerate(task.segment_id)}
                    >
                      Regenerate
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}