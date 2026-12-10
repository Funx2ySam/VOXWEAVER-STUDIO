import type { SegmentGenerationTask } from "@voxweaver/shared";
import { CheckCircle2, Download, ListMusic, Loader2, RefreshCw, XCircle } from "lucide-react";
import { TrackedDownloadLink } from "./TrackedDownloadLink";
import { AudioPlayer, Badge, Button, Card, CardContent, CardHeader, CardTitle } from "./ui";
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

export function SegmentTaskQueue({
  title,
  tasks,
  projectId,
  cacheKey = 0,
  disabled = false,
  onRegenerate,
}: Props) {
  const { t } = useI18n();

  if (!tasks.length) return null;

  const successCount = tasks.filter((item) => item.status === "success").length;
  const failedCount = tasks.filter((item) => item.status === "failed").length;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListMusic className="h-4 w-4 text-[var(--primary)]" />
            {title}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="success" className="text-[10px]">
              {successCount}/{tasks.length} done
            </Badge>
            {failedCount > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {failedCount} failed
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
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
      </CardContent>
    </Card>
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
  const audioKey =
    projectId && task.status === "success" ? `${projectId}:${task.segment_id}` : null;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]/50 p-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
            {task.segment_id}
          </span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {task.role_id}
          </Badge>
          {task.status === "success" ? (
            <Badge variant="success" className="gap-1 text-[10px]">
              <CheckCircle2 className="h-2.5 w-2.5" />
              {task.status}
            </Badge>
          ) : task.status === "failed" ? (
            <Badge variant="destructive" className="gap-1 text-[10px]">
              <XCircle className="h-2.5 w-2.5" />
              {task.status}
            </Badge>
          ) : (
            <Badge variant="warning" className="gap-1 text-[10px]">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              {task.status}
            </Badge>
          )}
        </div>
        {task.tts_text && (
          <p className="line-clamp-1 text-xs text-[var(--muted-foreground)]">{task.tts_text}</p>
        )}
        {task.error && <p className="text-xs text-red-400">{task.error}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 md:min-w-[320px] md:justify-end">
        {audioSrc && (
          <div className="w-full md:w-56">
            <AudioPlayer src={audioSrc} compact title={`${task.segment_id} · ${task.role_id}`} />
          </div>
        )}
        <div className="flex items-center gap-1.5">
          {downloadHref && audioKey && (
            <TrackedDownloadLink
              audioKey={audioKey}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--secondary)] px-2.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]/80"
              href={downloadHref}
            >
              <Download className="h-3 w-3" />
              {t("segmentQueue.download")}
            </TrackedDownloadLink>
          )}
          {onRegenerate && (
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => onRegenerate(task.segment_id)}
              className="h-7 gap-1 text-xs"
            >
              <RefreshCw className="h-3 w-3" />
              {t("segmentQueue.regenerate")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
