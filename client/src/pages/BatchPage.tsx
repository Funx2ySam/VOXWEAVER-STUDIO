import { useEffect, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Loader2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { AiOptimizeMode, BatchFileJob, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Switch } from "../components/ui/Switch";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useVoiceBindingState } from "../hooks/useVoiceBindingState";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";
import { usePendingAudioStore } from "../stores/pending-audio";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, downloadUrl } from "../utils/api";

export function BatchPage() {
  const { t, locale } = useI18n();
  const zh = locale === "zh";
  const { fishModel, deepseekModel, load, setFishModel, setDeepseekModel } = useSettingsStore();
  const globalVoice = useVoiceBindingState("batch-global");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [jobs, setJobs] = useState<BatchFileJob[]>([]);
  const [aiMode, setAiMode] = useState<AiOptimizeMode>("light");
  const [perFileBindings, setPerFileBindings] = useState<Record<string, VoiceBinding>>({});
  const [useGlobalBinding, setUseGlobalBinding] = useState<Record<string, boolean>>({});
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [zipId, setZipId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void load();
  }, [load]);

  const uploadFiles = async (files: FileList | File[] | null) => {
    const fileArr = files ? Array.from(files).filter((f) => f.name.toLowerCase().endsWith(".txt")) : [];
    if (!fileArr.length) return;
    setLoading(t("batch.loadingOptimize"));
    setError("");
    const form = new FormData();
    fileArr.forEach((f) => form.append("files", f));
    form.append("mode", aiMode);
    form.append("model", deepseekModel);
    form.append("fish_model", fishModel);
    try {
      const result = await apiFetch<{ jobs: BatchFileJob[] }>("/ai/optimize-files", {
        method: "POST",
        body: form,
      });
      setJobs(result.jobs);
      const globalFlags: Record<string, boolean> = {};
      result.jobs.forEach((j) => {
        globalFlags[j.file_id] = true;
      });
      setUseGlobalBinding(globalFlags);
      toast.success(
        zh ? `已处理 ${result.jobs.length} 个文本文件` : `Processed ${result.jobs.length} text files`
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  const getOptimizedText = (job: BatchFileJob) =>
    job.optimized_project?.segments.map((s) => s.tts_text).join("\n\n") ?? job.original_text;

  const updateJobText = (fileId: string, value: string) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.file_id !== fileId) return j;
        if (!j.optimized_project) {
          return { ...j, original_text: value };
        }
        const parts = value.split("\n\n");
        const template = j.optimized_project.segments[0];
        const segments = parts.map((part, idx) => {
          const existing = j.optimized_project!.segments[idx];
          if (existing) {
            return { ...existing, order: idx + 1, tts_text: part, optimized_text: part };
          }
          return {
            ...(template ?? {
              segment_id: `seg_${String(idx + 1).padStart(3, "0")}`,
              role_id: "narrator",
              role_name: "Narrator",
              segment_type: "narration" as const,
              original_text: part,
              emotion_tags: [],
              fish_params: {},
            }),
            segment_id: `seg_${String(idx + 1).padStart(3, "0")}`,
            order: idx + 1,
            tts_text: part,
            optimized_text: part,
          };
        });
        return { ...j, optimized_project: { ...j.optimized_project, segments } };
      })
    );
  };

  const resolveBinding = (fileId: string): VoiceBinding => {
    if (useGlobalBinding[fileId] ?? true) return globalVoice.bindingForJsonApi();
    const b = perFileBindings[fileId];
    if (!b) return globalVoice.binding;
    if (b.type === "instant_clone") {
      const refs = b.references ?? [];
      if (!refs.length || !refs.every((r) => r.file_id)) {
        throw new Error(t("batch.uploadRefError", { fileId }));
      }
    }
    return b;
  };

  const generateBatch = async () => {
    setLoading(t("batch.loadingGenerate"));
    setError("");
    try {
      const perFile: Record<string, VoiceBinding> = {};
      jobs.forEach((job) => {
        if (!(useGlobalBinding[job.file_id] ?? true)) {
          perFile[job.file_id] = resolveBinding(job.file_id);
        }
      });
      const outputFormat =
        fishParams.format === "wav" || fishParams.format === "opus" ? fishParams.format : "mp3";
      const result = await apiFetch<{
        download_id: string;
        manifest?: {
          files?: Array<{
            file_id: string;
            tts_status: BatchFileJob["tts_status"];
            error?: string | null;
          }>;
        };
      }>("/batch/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobs,
          global_voice_binding: globalVoice.bindingForJsonApi(),
          per_file_voice_bindings: Object.keys(perFile).length ? perFile : undefined,
          fish_params: fishParams,
          fish_model: fishModel,
          generate_mode: "single_voice_per_file",
          output_format: outputFormat,
        }),
      });

      const statusByFile = new Map((result.manifest?.files ?? []).map((f) => [f.file_id, f]));
      if (statusByFile.size > 0) {
        setJobs((prev) =>
          prev.map((job) => {
            const updated = statusByFile.get(job.file_id);
            if (!updated) return job;
            return {
              ...job,
              tts_status: updated.tts_status,
              error: updated.error ?? undefined,
            };
          })
        );
      }

      const failedFiles = (result.manifest?.files ?? []).filter((f) => f.tts_status === "failed");
      const downloadId = result.download_id;
      setZipId(downloadId);
      const pending = usePendingAudioStore.getState();
      pending.register(downloadId, t("batch.downloadZip"), "batch", { replaceScope: true });

      const link = document.createElement("a");
      link.href = downloadUrl(downloadId, "batch-output.zip");
      link.download = "batch-output.zip";
      link.click();
      pending.markDownloaded(downloadId);

      if (failedFiles.length > 0) {
        const firstErr = failedFiles[0]?.error;
        const msg = `${failedFiles.length}/${jobs.length} file(s) failed TTS${firstErr ? `: ${firstErr}` : ""}`;
        setError(msg);
        toast.warning(msg);
      } else {
        toast.success(t("batch.zipAutoDownloaded"));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  const defaultBinding: VoiceBinding = { type: "default", label: t("common.defaultFishVoice") };
  const ttsSuccessCount = jobs.filter((j) => j.tts_status === "success").length;
  const ttsFailCount = jobs.filter((j) => j.tts_status === "failed").length;

  const statusBadge = (label: string, status: string) => {
    const variant =
      status === "success"
        ? "success"
        : status === "failed"
          ? "danger"
          : status === "running"
            ? "cyan"
            : "default";
    return (
      <Badge variant={variant}>
        {label}: {status}
      </Badge>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-xl font-bold tracking-tight">
            <Layers className="h-5 w-5 text-[var(--cyan)]" />
            {t("batch.title")}
          </h2>
          <p className="mt-1 mb-0 text-xs text-[var(--text-muted)]">{t("batch.aiOptimizeHint")}</p>
        </div>
        {jobs.length > 0 && (
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              {zh ? "文件" : "Files"}: {jobs.length}
            </Badge>
            {ttsSuccessCount > 0 && (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" /> {ttsSuccessCount}
              </Badge>
            )}
            {ttsFailCount > 0 && (
              <Badge variant="danger">
                <XCircle className="h-3 w-3" /> {ttsFailCount}
              </Badge>
            )}
          </div>
        )}
      </div>

      {/* Top Deck */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void uploadFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition",
                  dragOver
                    ? "border-[var(--cyan)] bg-[var(--cyan-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)]"
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void uploadFiles(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
                <UploadCloud className="mb-2 h-8 w-8 text-[var(--cyan)]" />
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {t("batch.uploadMultiple")}
                </div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">
                  {zh ? "拖拽多个 .txt 文件到此处，或点击浏览上传" : "Drag & drop .txt files here or click to browse"}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="field mb-0">
                  <label>{t("home.aiMode")}</label>
                  <select
                    value={aiMode}
                    onChange={(e) => setAiMode(e.target.value as AiOptimizeMode)}
                  >
                    <option value="none">{t("home.aiModeNone")}</option>
                    <option value="light">{t("home.aiModeLight")}</option>
                    <option value="expressive">{t("home.aiModeExpressive")}</option>
                    <option value="narration">{t("home.aiModeNarration")}</option>
                  </select>
                </div>
                <div className="field mb-0">
                  <label>{t("home.deepseekModel")}</label>
                  <select
                    value={deepseekModel}
                    onChange={(e) => setDeepseekModel(e.target.value)}
                  >
                    <option value="deepseek-v4-flash">deepseek-v4-flash</option>
                    <option value="deepseek-v4-pro">deepseek-v4-pro</option>
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>

          <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />
        </div>

        <div className="space-y-4 xl:col-span-5">
          <Card className="border-indigo-500/25 bg-gradient-to-b from-[var(--bg-surface)] to-[var(--bg-elevated)]">
            <CardContent className="space-y-3 p-4">
              <Button
                size="lg"
                className="w-full"
                onClick={generateBatch}
                disabled={!jobs.length || !!loading}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
                {loading || t("batch.generateZip")}
              </Button>
              {zipId && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]">
                  <span>{t("batch.zipAutoDownloaded")}</span>
                  <a
                    href={downloadUrl(zipId, "batch-output.zip")}
                    download="batch-output.zip"
                    className="font-semibold underline"
                  >
                    {t("common.download")}
                  </a>
                </div>
              )}
              {error && (
                <div className="rounded-lg border border-red-500/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {error}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <FishModelSelect value={fishModel} onChange={setFishModel} />
            </CardContent>
          </Card>

          <VoiceBindingPanel
            apiMode="upload-first"
            binding={globalVoice.binding}
            onChange={globalVoice.setBinding}
          />
        </div>
      </div>

      {/* File Queue Cards */}
      {jobs.length > 0 && (
        <div className="space-y-3">
          {jobs.map((job, idx) => {
            const usingGlobal = useGlobalBinding[job.file_id] ?? true;
            return (
              <Card key={job.file_id}>
                <CardHeader>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-elevated)] font-mono text-xs text-[var(--text-muted)]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <FileText className="h-4 w-4 shrink-0 text-[var(--cyan)]" />
                    <CardTitle className="truncate">{job.filename}</CardTitle>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {statusBadge("AI", job.ai_status)}
                    {statusBadge("TTS", job.tts_status)}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const blob = new Blob([job.original_text], { type: "text/plain" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = job.filename;
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t("batch.downloadOriginal")}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {job.error && (
                    <div className="rounded-lg border border-red-500/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                      {job.error}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
                    <span className="text-xs text-[var(--text-secondary)]">
                      {t("batch.useGlobalBinding")}
                    </span>
                    <Switch
                      checked={usingGlobal}
                      onCheckedChange={(checked) =>
                        setUseGlobalBinding((prev) => ({ ...prev, [job.file_id]: checked }))
                      }
                    />
                  </div>

                  {!usingGlobal && (
                    <VoiceBindingPanel
                      compact
                      apiMode="upload-first"
                      binding={perFileBindings[job.file_id] ?? defaultBinding}
                      onChange={(b) =>
                        setPerFileBindings((prev) => ({ ...prev, [job.file_id]: b }))
                      }
                    />
                  )}

                  <div className="field mb-0">
                    <label>{t("batch.previewText")}</label>
                    <textarea
                      className="textarea-md font-mono text-[13px]"
                      value={getOptimizedText(job)}
                      onChange={(e) => updateJobText(job.file_id, e.target.value)}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
