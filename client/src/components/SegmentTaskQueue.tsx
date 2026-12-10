import type { SegmentGenerationTask } from "@voxweaver/shared";
import { TrackedDownloadLink } from "./TrackedDownloadLink";
import { useI18n } from "../i18n";
import { audioDownloadUrl, downloadUrl } from "../utils/api";

type TaskWithDownload = SegmentGenerationTask & { audio_download_path?: string };

type Props = {
  title: string;
  tasks: TaskWithDownload[];
  projectId: string | null;
  cacheKey?: number;
  disabled?: boolean;
  onRegenerate?: (segmentId: string) => void;
};

export function SegmentTaskQueue({ title, tasks, projectId, cacheKey = 0, disabled = false, onRegenerate }: Props) {
  const { t } = useI18n();

  if (!tasks.length) return null;

  return (
    <div className="card">
      <h3>{title}</h3>
      <table className="table">
        <thead>
          <tr>
            <th>{t("segmentQueue.segment")}</th>
            <th>{t("segmentQueue.role")}</th>
            <th>{t("segmentQueue.status")}</th>
            <th>{t("segmentQueue.preview")}</th>
            <th>{t("segmentQueue.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <SegmentRow
              key={task.task_id}
              task={task}
              projectId={projectId}
              cacheKey={cacheKey}
              disabled={disabled}
              onRegenerate={onRegenerate}
              t={t}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SegmentRow({
  task,
  projectId,
  cacheKey,
  disabled,
  onRegenerate,
  t,
}: {
  task: TaskWithDownload;
  projectId: string | null;
  cacheKey: number;
  disabled: boolean;
  onRegenerate?: (segmentId: string) => void;
  t: (key: string) => string;
}) {
  const audioSrc =
    projectId && task.audio_download_path && task.status === "success"
      ? `${downloadUrl(projectId, task.audio_download_path)}?v=${cacheKey}`
      : null;
  const downloadHref =
    projectId && task.audio_download_path && task.status === "success"
      ? audioDownloadUrl(projectId, task.tts_text, task.audio_download_path)
      : null;
  const audioKey = projectId && task.status === "success" ? `${projectId}:${task.segment_id}` : null;

  return (
    <tr>
      <td>{task.segment_id}</td>
      <td>{task.role_id}</td>
      <td className={task.status === "failed" ? "status error" : "status"}>
        {task.status}
        {task.error ? ` — ${task.error}` : ""}
      </td>
      <td>{audioSrc ? <audio controls src={audioSrc} /> : "—"}</td>
      <td>
        {downloadHref && audioKey && (
          <TrackedDownloadLink audioKey={audioKey} className="btn secondary" href={downloadHref}>
            {t("segmentQueue.download")}
          </TrackedDownloadLink>
        )}
        {onRegenerate && (
          <button
            type="button"
            className="btn secondary"
            disabled={disabled}
            onClick={() => onRegenerate(task.segment_id)}
          >
            {t("segmentQueue.regenerate")}
          </button>
        )}
      </td>
    </tr>
  );
}