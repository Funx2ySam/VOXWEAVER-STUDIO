import { useState } from "react";
import type { BatchFileJob, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { apiFetch, downloadUrl } from "../utils/api";

export function BatchPage() {
  const [jobs, setJobs] = useState<BatchFileJob[]>([]);
  const [globalBinding, setGlobalBinding] = useState<VoiceBinding>({ type: "default", label: "Default Fish Voice" });
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [zipId, setZipId] = useState<string | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setLoading("Optimizing files...");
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
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const generateBatch = async () => {
    setLoading("Generating batch...");
    setError("");
    try {
      const result = await apiFetch<{ download_id: string }>("/batch/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobs,
          global_voice_binding: globalBinding,
          fish_params: fishParams,
          generate_mode: "single_voice_per_file",
          output_format: "mp3",
        }),
      });
      setZipId(result.download_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  return (
    <div>
      <h2>Batch TXT Generation</h2>
      <div className="card">
        <div className="field">
          <label>Upload multiple .txt files</label>
          <input type="file" accept=".txt" multiple onChange={(e) => uploadFiles(e.target.files)} />
        </div>
        <VoiceBindingPanel binding={globalBinding} onChange={setGlobalBinding} />
        <FishParamsPanel params={fishParams} onChange={setFishParams} />
        <div className="actions">
          <button type="button" className="btn" onClick={generateBatch} disabled={!jobs.length || !!loading}>
            Batch generate & ZIP
          </button>
          {zipId && (
            <a className="btn secondary" href={downloadUrl(zipId, "batch-output.zip")}>
              Download ZIP
            </a>
          )}
        </div>
      </div>

      {jobs.map((job) => (
        <div key={job.file_id} className="card">
          <h3>{job.filename}</h3>
          <p className="status">
            AI: {job.ai_status} · TTS: {job.tts_status}
          </p>
          {job.error && <p className="status error">{job.error}</p>}
          <textarea
            value={job.optimized_project?.segments.map((s) => s.tts_text).join("\n\n") ?? job.original_text}
            onChange={(e) => {
              const value = e.target.value;
              setJobs((prev) =>
                prev.map((j) =>
                  j.file_id === job.file_id && j.optimized_project
                    ? {
                        ...j,
                        optimized_project: {
                          ...j.optimized_project,
                          segments: [{ ...j.optimized_project.segments[0], tts_text: value, optimized_text: value }],
                        },
                      }
                    : j
                )
              );
            }}
          />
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
              Download original
            </button>
          </div>
        </div>
      ))}

      {loading && <p className="status">{loading}</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}