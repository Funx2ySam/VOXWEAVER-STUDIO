import { useState } from "react";
import type { AiOptimizedProject, FishTTSRequest, SegmentGenerationTask, VoiceBinding } from "@voxweaver/shared";
import { defaultFishParams } from "@voxweaver/shared";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { SegmentTaskQueue } from "../components/SegmentTaskQueue";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, downloadUrl } from "../utils/api";

type TaskWithDownload = SegmentGenerationTask & { audio_download_path?: string };

type StudioGenerateResult = {
  tasks: TaskWithDownload[];
  merged?: { mergedPath: string; downloadId: string };
  projectId: string;
  exports?: {
    project_json: string;
    optimized_script: string;
    segments_csv: string;
    merged_mp3: string;
    all_segments_zip: string;
  };
};

function mergeTasksBySegment(existing: TaskWithDownload[], incoming: TaskWithDownload[]): TaskWithDownload[] {
  const map = new Map(existing.map((t) => [t.segment_id, t]));
  for (const task of incoming) map.set(task.segment_id, task);
  return Array.from(map.values()).sort((a, b) => a.segment_id.localeCompare(b.segment_id));
}

export function StudioPage() {
  const { deepseekModel } = useSettingsStore();
  const [text, setText] = useState("");
  const [project, setProject] = useState<AiOptimizedProject | null>(null);
  const [roleBindings, setRoleBindings] = useState<Record<string, VoiceBinding>>({});
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [previewTasks, setPreviewTasks] = useState<TaskWithDownload[]>([]);
  const [finalTasks, setFinalTasks] = useState<TaskWithDownload[]>([]);
  const [studioProjectId, setStudioProjectId] = useState<string | null>(null);
  const [exportsReady, setExportsReady] = useState(false);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const splitRoles = async () => {
    setLoading("Splitting roles...");
    setError("");
    setStudioProjectId(null);
    setPreviewTasks([]);
    setFinalTasks([]);
    setExportsReady(false);
    try {
      const result = await apiFetch<{ project: AiOptimizedProject }>("/ai/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode: "multi_role", model: deepseekModel }),
      });
      setProject(result.project);
      const bindings: Record<string, VoiceBinding> = {};
      result.project.roles.forEach((r) => {
        bindings[r.role_id] = { type: "default", label: "Default Fish Voice" };
      });
      setRoleBindings(bindings);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const generate = async (mode: "preview" | "final", segmentIds?: string[]) => {
    if (!project) return;
    setLoading(`${mode} generation...`);
    setError("");
    try {
      const result = await apiFetch<StudioGenerateResult>("/segments/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          role_voice_bindings: roleBindings,
          default_fish_params: fishParams,
          mode,
          segment_ids: segmentIds,
          project_id: studioProjectId ?? undefined,
        }),
      });

      setStudioProjectId((prev) => prev ?? result.projectId);

      if (mode === "preview") {
        setPreviewTasks((prev) => mergeTasksBySegment(prev, result.tasks));
      } else {
        setFinalTasks(result.tasks);
        setExportsReady(!!result.exports);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  return (
    <div>
      <h2>Multi-Role Studio</h2>
      <div className="card">
        <div className="field">
          <label>Long text</label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={splitRoles} disabled={!text || !!loading}>
            AI split roles
          </button>
          <button type="button" className="btn secondary" onClick={() => generate("preview")} disabled={!project}>
            Preview queue
          </button>
          <button type="button" className="btn" onClick={() => generate("final")} disabled={!project}>
            Final queue + merge
          </button>
        </div>
        {studioProjectId && <p className="status">Studio project: {studioProjectId}</p>}
      </div>

      <FishParamsPanel params={fishParams} onChange={setFishParams} />

      {project && (
        <>
          <div className="card">
            <h3>Roles</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Style</th>
                  <th>Voice</th>
                </tr>
              </thead>
              <tbody>
                {project.roles.map((role) => (
                  <tr key={role.role_id}>
                    <td>{role.role_name}</td>
                    <td>{role.role_type}</td>
                    <td>{role.suggested_voice_style}</td>
                    <td>
                      <VoiceBindingPanel
                        compact
                        binding={roleBindings[role.role_id] ?? { type: "default", label: "Default Fish Voice" }}
                        onChange={(b) => setRoleBindings((prev) => ({ ...prev, [role.role_id]: b }))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h3>Segments</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Role</th>
                  <th>TTS text</th>
                  <th>Pause</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {project.segments
                  .slice()
                  .sort((a, b) => a.order - b.order)
                  .map((seg) => (
                    <tr key={seg.segment_id}>
                      <td>{seg.order}</td>
                      <td>{seg.role_name}</td>
                      <td>
                        <textarea
                          value={seg.tts_text}
                          onChange={(e) => {
                            const value = e.target.value;
                            setProject((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    segments: prev.segments.map((s) =>
                                      s.segment_id === seg.segment_id ? { ...s, tts_text: value } : s
                                    ),
                                  }
                                : prev
                            );
                          }}
                        />
                      </td>
                      <td>{seg.pause_after_ms ?? 0}ms</td>
                      <td>
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() => generate("preview", [seg.segment_id])}
                        >
                          Preview
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <SegmentTaskQueue
        title="Preview queue"
        tasks={previewTasks}
        projectId={studioProjectId}
        onRegenerate={(segmentId) => generate("preview", [segmentId])}
      />

      <SegmentTaskQueue
        title="Final queue"
        tasks={finalTasks}
        projectId={studioProjectId}
        onRegenerate={(segmentId) => generate("final", [segmentId])}
      />

      {studioProjectId && exportsReady && (
        <div className="card">
          <h3>Merged output & exports</h3>
          <audio controls src={downloadUrl(studioProjectId, "merged.mp3")} />
          <div className="actions">
            <a className="btn" href={downloadUrl(studioProjectId, "merged.mp3")}>
              merged.mp3
            </a>
            <a className="btn secondary" href={downloadUrl(studioProjectId, "project.json")}>
              project.json
            </a>
            <a className="btn secondary" href={downloadUrl(studioProjectId, "optimized-script.txt")}>
              optimized-script.txt
            </a>
            <a className="btn secondary" href={downloadUrl(studioProjectId, "segments.csv")}>
              segments.csv
            </a>
            <a className="btn secondary" href={downloadUrl(studioProjectId, "all-segments.zip")}>
              all-segments.zip
            </a>
          </div>
        </div>
      )}

      {loading && <p className="status">{loading}</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}