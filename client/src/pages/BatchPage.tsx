import { useState } from "react";
import type { BatchFileJob, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useVoiceBindingState } from "../hooks/useVoiceBindingState";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { apiFetch, downloadUrl } from "../utils/api";

export function BatchPage() {
  const { t } = useI18n();
  const globalVoice = useVoiceBindingState("batch-global");
  const [jobs, setJobs] = useState<BatchFileJob[]>([]);
  const [perFileBindings, setPerFileBindings] = useState<Record<string, VoiceBinding>>({});
  const [useGlobalBinding, setUseGlobalBinding] = useState<Record<string, boolean>>({});
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [zipId, setZipId] = useState<string | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setLoading(t("batch.loadingOptimize"));
    setError("");
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    form.append("mode", "light");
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
        if (j.file_id !== fileId || !j.optimized_project) return j;
        const parts = value.split("\n\n");
        const segments = j.optimized_project.segments.map((seg, idx) => ({
          ...seg,
          tts_text: parts[idx] ?? parts[0] ?? value,
          optimized_text: parts[idx] ?? parts[0] ?? value,
        }));
        if (parts.length === 1 && segments.length === 1) {
          segments[0] = { ...segments[0], tts_text: value, optimized_text: value };
        }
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
      const result = await apiFetch<{ download_id: string }>("/batch/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobs,
          global_voice_binding: globalVoice.bindingForJsonApi(),
          per_file_voice_bindings: Object.keys(perFile).length ? perFile : undefined,
          fish_params: fishParams,
          generate_mode: "single_voice_per_file",
          output_format: "mp3",
        }),
      });
      const downloadId = result.download_id;
      setZipId(downloadId);
      const pending = usePendingAudioStore.getState();
      pending.register(downloadId, t("batch.downloadZip"), "batch", { replaceScope: true });

      const link = document.createElement("a");
      link.href = downloadUrl(downloadId, "batch-output.zip");
      link.download = "batch-output.zip";
      link.click();
      pending.markDownloaded(downloadId);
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
        <VoiceBindingPanel
          apiMode="upload-first"
          binding={globalVoice.binding}
          onChange={globalVoice.setBinding}
        />
        <FishParamsPanel params={fishParams} onChange={setFishParams} />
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
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = job.filename;
                a.click();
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