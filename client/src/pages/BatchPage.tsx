import { useEffect, useState } from "react";
import type { BatchFileJob, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useVoiceBindingState } from "../hooks/useVoiceBindingState";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, downloadUrl } from "../utils/api";

export function BatchPage() {
  const { t } = useI18n();
  const { fishModel, load, setFishModel } = useSettingsStore();
  const globalVoice = useVoiceBindingState("batch-global");
  const [jobs, setJobs] = useState<BatchFileJob[]>([]);
  const [perFileBindings, setPerFileBindings] = useState<Record<string, VoiceBinding>>({});
  const [useGlobalBinding, setUseGlobalBinding] = useState<Record<string, boolean>>({});
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [zipId, setZipId] = useState<string | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void load();
  }, [load]);

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setLoading(t("batch.loadingOptimize"));
    setError("");
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    form.append("mode", "light");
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
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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

      const statusByFile = new Map(
        (result.manifest?.files ?? []).map((f) => [f.file_id, f])
      );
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
        setError(
          `${failedFiles.length}/${jobs.length} file(s) failed TTS${firstErr ? `: ${firstErr}` : ""}`
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const defaultBinding: VoiceBinding = { type: "default", label: t("common.defaultFishVoice") };

  return (
    <div>
      <div className="page-heading">
        <h2>{t("batch.title")}</h2>
        <span className="status muted small">{t("batch.aiOptimizeHint")}</span>
      </div>
      <div className="card">
        <div className="field">
          <label>{t("batch.uploadMultiple")}</label>
          <input type="file" accept=".txt" multiple onChange={(e) => uploadFiles(e.target.files)} />
        </div>
        <FishModelSelect value={fishModel} onChange={setFishModel} />
        <VoiceBindingPanel
          apiMode="upload-first"
          binding={globalVoice.binding}
          onChange={globalVoice.setBinding}
        />
        <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />
        <div className="actions">
          <button type="button" className="btn" onClick={generateBatch} disabled={!jobs.length || !!loading}>
            {t("batch.generateZip")}
          </button>
          {zipId && <p className="status success small">{t("batch.zipAutoDownloaded")}</p>}
        </div>
      </div>

      {jobs.map((job) => (
        <div key={job.file_id} className="card">
          <h3>{job.filename}</h3>
          <p className="status">
            {t("batch.aiTtsStatus", { ai: job.ai_status, tts: job.tts_status })}
          </p>
          {job.error && <p className="status error">{job.error}</p>}
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={useGlobalBinding[job.file_id] ?? true}
                onChange={(e) =>
                  setUseGlobalBinding((prev) => ({ ...prev, [job.file_id]: e.target.checked }))
                }
              />{" "}
              {t("batch.useGlobalBinding")}
            </label>
          </div>
          {!(useGlobalBinding[job.file_id] ?? true) && (
            <VoiceBindingPanel
              apiMode="upload-first"
              binding={perFileBindings[job.file_id] ?? defaultBinding}
              onChange={(b) => setPerFileBindings((prev) => ({ ...prev, [job.file_id]: b }))}
            />
          )}
          <div className="field">
            <label>{t("batch.previewText")}</label>
            <textarea
              className="textarea-md"
              value={getOptimizedText(job)}
              onChange={(e) => updateJobText(job.file_id, e.target.value)}
            />
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn secondary"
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
              {t("batch.downloadOriginal")}
            </button>
          </div>
        </div>
      ))}

      {loading && <p className="status">{loading}</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}