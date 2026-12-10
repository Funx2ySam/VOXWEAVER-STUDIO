import { useEffect, useState } from "react";
import type { AiOptimizedProject, FishTTSRequest, ProjectCoverageReport, VoiceBinding } from "@voxweaver/shared";
import { buildProjectCoverageReport, defaultFishParams } from "@voxweaver/shared";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { SegmentTaskQueue } from "../components/SegmentTaskQueue";
import { RoleVoiceAudition, type RoleVoicePhase } from "../components/RoleVoiceAudition";
import { useSegmentTaskQueues } from "../hooks/useSegmentTaskQueues";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";

type StudioGenerateResult = {
  tasks: import("../hooks/useSegmentTaskQueues").TaskWithDownload[];
  merged?: { mergedPath: string; downloadId: string };
  projectId: string;
  exports?: Record<string, string>;
  merge_error?: string;
  native_dialogue_script?: string;
};

type RoleAuditionState = {
  phase: RoleVoicePhase;
  sampleText: string;
  lastDownloadId?: string;
};

function mergeRoleState(
  project: AiOptimizedProject,
  prevBindings: Record<string, VoiceBinding>,
  prevAuditions: Record<string, RoleAuditionState>,
  defaultVoiceLabel: string,
  defaultSampleText: string
): { bindings: Record<string, VoiceBinding>; auditions: Record<string, RoleAuditionState> } {
  const bindings = { ...prevBindings };
  const auditions = { ...prevAuditions };
  project.roles.forEach((role) => {
    if (!bindings[role.role_id]) {
      bindings[role.role_id] = { type: "default", label: defaultVoiceLabel };
    }
    if (!auditions[role.role_id]) {
      const segment = project.segments.find((s) => s.role_id === role.role_id);
      auditions[role.role_id] = {
        phase: "audition",
        sampleText: segment?.tts_text ?? defaultSampleText,
      };
    }
  });
  return { bindings, auditions };
}

export function StudioPage() {
  const { t } = useI18n();
  const { fishModel, fishModelSpecs, load, setFishModel } = useSettingsStore();
  const defaultVoiceLabel = t("common.defaultFishVoice");
  const defaultSampleText = t("studio.defaultSampleText");

  const [splitModel, setSplitModel] = useState("deepseek-v4-pro");
  const [autoReview, setAutoReview] = useState(false);
  const [synthesisStrategy, setSynthesisStrategy] = useState<"segmented" | "native_dialogue">("segmented");
  const [roleFishModels, setRoleFishModels] = useState<Record<string, string>>({});
  const [nativeDialogueScript, setNativeDialogueScript] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<{
    before?: ProjectCoverageReport;
    after?: ProjectCoverageReport;
  } | null>(null);
  const queues = useSegmentTaskQueues();
  const [text, setText] = useState("");
  const [project, setProject] = useState<AiOptimizedProject | null>(null);
  const [roleBindings, setRoleBindings] = useState<Record<string, VoiceBinding>>({});
  const [roleAuditions, setRoleAuditions] = useState<Record<string, RoleAuditionState>>({});
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [studioProjectId, setStudioProjectId] = useState<string | null>(null);
  const [exportsReady, setExportsReady] = useState(false);
  const [audioVersion, setAudioVersion] = useState(0);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void load();
  }, [load]);

  const assertRoleBindingsReady = (bindings: Record<string, VoiceBinding>) => {
    for (const [roleId, binding] of Object.entries(bindings)) {
      if (binding.type === "instant_clone") {
        const refs = binding.references ?? [];
        if (!refs.length || !refs.every((r) => r.file_id)) {
          throw new Error(t("studio.uploadRefError", { roleId }));
        }
      }
      if (binding.type === "persistent_clone" && binding.state !== "trained") {
        throw new Error(t("studio.cloneTrainingError", { roleId }));
      }
    }
  };

  const applyProject = (
    nextProject: AiOptimizedProject,
    base?: { bindings: Record<string, VoiceBinding>; auditions: Record<string, RoleAuditionState> },
    resetBindings = false
  ) => {
    const merged = mergeRoleState(
      nextProject,
      resetBindings ? {} : (base?.bindings ?? roleBindings),
      resetBindings ? {} : (base?.auditions ?? roleAuditions),
      defaultVoiceLabel,
      defaultSampleText
    );
    setProject(nextProject);
    setRoleBindings(merged.bindings);
    setRoleAuditions(merged.auditions);
    return merged;
  };

  const reviewProject = async (
    currentProject: AiOptimizedProject,
    base?: { bindings: Record<string, VoiceBinding>; auditions: Record<string, RoleAuditionState> }
  ) => {
    const result = await apiFetch<{
      project: AiOptimizedProject;
      coverage: { before: ProjectCoverageReport; after: ProjectCoverageReport };
    }>("/ai/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        original_text: text,
        project: currentProject,
        model: splitModel,
        fish_model: fishModel,
      }),
    });
    applyProject(result.project, base);
    setCoverage(result.coverage);
    return result;
  };

  const splitRoles = async () => {
    setLoading(t("studio.loadingSplit"));
    setError("");
    setStudioProjectId(null);
    queues.resetQueues();
    setExportsReady(false);
    setNativeDialogueScript(null);
    setRoleFishModels({});
    setCoverage(null);
    try {
      const result = await apiFetch<{ project: AiOptimizedProject }>("/ai/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode: "multi_role", model: splitModel, fish_model: fishModel }),
      });
      const roleState = applyProject(result.project, undefined, true);
      const before = buildProjectCoverageReport(text, result.project);
      setCoverage({ before });

      if (autoReview || before.likely_incomplete) {
        setLoading(t("studio.loadingReviewMissing"));
        await reviewProject(result.project, roleState);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const runReview = async () => {
    if (!project) return;
    setLoading(t("studio.loadingReview"));
    setError("");
    try {
      await reviewProject(project);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const mergedLabel =
    project?.segments.map((s) => s.tts_text).join("") ?? t("studio.mergedAudioName");

  const generate = async (mode: "preview" | "final", segmentIds?: string[]) => {
    if (!project) return;
    const modeLabel = mode === "preview" ? t("studio.modePreview") : t("studio.modeFinal");
    setLoading(t("studio.loadingGeneration", { mode: modeLabel }));
    setError("");
    try {
      assertRoleBindingsReady(roleBindings);
      const effectiveStrategy = mode === "final" ? synthesisStrategy : "segmented";
      const activeRoleModels: Record<string, string> = {};
      if (effectiveStrategy === "segmented") {
        for (const [roleId, overrideModel] of Object.entries(roleFishModels)) {
          if (overrideModel) activeRoleModels[roleId] = overrideModel;
        }
      }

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
          fish_model: fishModel,
          role_fish_models: Object.keys(activeRoleModels).length ? activeRoleModels : undefined,
          synthesis_strategy: effectiveStrategy,
        }),
      });

      const projectId = result.projectId;
      setStudioProjectId((prev) => prev ?? projectId);
      setAudioVersion((v) => v + 1);
      if (result.tasks.length > 0) {
        queues.upsertTasks(mode, result.tasks);
      }
      setNativeDialogueScript(result.native_dialogue_script ?? null);

      const pending = usePendingAudioStore.getState();
      for (const task of result.tasks) {
        if (task.status === "success") {
          pending.register(`${projectId}:${task.segment_id}`, task.tts_text, "studio", { reset: true });
        }
      }
      if (mode === "final" && result.exports) {
        pending.register(`${projectId}:merged.mp3`, mergedLabel, "studio", { reset: true });
        setExportsReady(true);
      } else if (mode === "final" && result.merge_error) {
        setExportsReady(false);
        setError(result.merge_error);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  return (
    <div>
      <h2>{t("studio.title")}</h2>
      <div className="card">
        <div className="field">
          <label>{t("studio.longText")}</label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="field inline-field">
          <label>{t("studio.splitModel")}</label>
          <select value={splitModel} onChange={(e) => setSplitModel(e.target.value)}>
            <option value="deepseek-v4-pro">{t("studio.splitModelPro")}</option>
            <option value="deepseek-v4-flash">{t("studio.splitModelFlash")}</option>
          </select>
        </div>
        <FishModelSelect value={fishModel} onChange={setFishModel} />
        <div className="field">
          <label>{t("fish.strategyLabel")}</label>
          <select
            value={synthesisStrategy}
            onChange={(e) => setSynthesisStrategy(e.target.value as "segmented" | "native_dialogue")}
          >
            <option value="segmented">{t("fish.strategySegmented")}</option>
            <option value="native_dialogue">{t("fish.strategyNativeDialogue")}</option>
          </select>
        </div>
        <div className="field inline-field">
          <label>
            <input
              type="checkbox"
              checked={autoReview}
              onChange={(e) => setAutoReview(e.target.checked)}
            />{" "}
            {t("studio.autoReview")}
          </label>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={splitRoles} disabled={!text || !!loading}>
            {t("studio.splitRoles")}
          </button>
          <button type="button" className="btn secondary" onClick={runReview} disabled={!project || !!loading}>
            {t("studio.aiReview")}
          </button>
          <button type="button" className="btn secondary" onClick={() => generate("preview")} disabled={!project || !!loading}>
            {t("studio.previewQueue")}
          </button>
          <button type="button" className="btn" onClick={() => generate("final")} disabled={!project || !!loading}>
            {t("studio.finalQueue")}
          </button>
        </div>
        {coverage && (
          <div className="card nested-card">
            <h4>{t("studio.coverageCheck")}</h4>
            <p className="status">
              {t("studio.coverageBefore", {
                pct: Math.round((coverage.before?.coverage_ratio ?? 0) * 100),
              })}
              {coverage.before?.likely_incomplete ? t("studio.likelyIncomplete") : ""}
              {coverage.after
                ? t("studio.coverageAfter", {
                    pct: Math.round(coverage.after.coverage_ratio * 100),
                    count: coverage.after.segment_count,
                  })
                : ""}
            </p>
            {project?.warnings?.length ? (
              <ul className="review-warnings">
                {project.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
        {studioProjectId && (
          <p className="status">{t("studio.studioProject", { id: studioProjectId })}</p>
        )}
      </div>

      <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />

      {project && (
        <>
          <div className="card">
            <h3>{t("studio.roles")}</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>{t("common.name")}</th>
                  <th>{t("common.type")}</th>
                  <th>{t("common.style")}</th>
                  <th>{t("fish.modelLabel")}</th>
                  <th>{t("studio.voice")}</th>
                </tr>
              </thead>
              <tbody>
                {project.roles.map((role) => {
                  const currentBinding = roleBindings[role.role_id];
                  const lockedTitle =
                    currentBinding?.type === "persistent_clone" ? currentBinding.title : undefined;
                  return (
                  <tr key={role.role_id}>
                    <td>{role.role_name}</td>
                    <td>{role.role_type}</td>
                    <td>{role.suggested_voice_style}</td>
                    <td>
                      <select
                        value={roleFishModels[role.role_id] ?? ""}
                        disabled={synthesisStrategy === "native_dialogue"}
                        onChange={(e) =>
                          setRoleFishModels((prev) => ({
                            ...prev,
                            [role.role_id]: e.target.value,
                          }))
                        }
                      >
                        <option value="">{t("fish.useProjectDefault", { model: fishModel })}</option>
                        {fishModelSpecs.map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {spec.label} ({spec.id})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <RoleVoiceAudition
                        roleId={role.role_id}
                        roleName={role.role_name}
                        voiceStyle={role.suggested_voice_style}
                        sampleText={
                          roleAuditions[role.role_id]?.sampleText ??
                          project.segments.find((s) => s.role_id === role.role_id)?.tts_text ??
                          defaultSampleText
                        }
                        fishParams={fishParams}
                        fishModel={roleFishModels[role.role_id] || fishModel}
                        binding={
                          currentBinding ?? { type: "default", label: defaultVoiceLabel }
                        }
                        phase={roleAuditions[role.role_id]?.phase ?? "audition"}
                        lastDownloadId={roleAuditions[role.role_id]?.lastDownloadId}
                        lockedTitle={lockedTitle}
                        onSampleTextChange={(sample) =>
                          setRoleAuditions((prev) => ({
                            ...prev,
                            [role.role_id]: {
                              phase: prev[role.role_id]?.phase ?? "audition",
                              sampleText: sample,
                              lastDownloadId: prev[role.role_id]?.lastDownloadId,
                            },
                          }))
                        }
                        onBindingChange={(b) =>
                          setRoleBindings((prev) => ({ ...prev, [role.role_id]: b }))
                        }
                        onPhaseChange={(phase) =>
                          setRoleAuditions((prev) => ({
                            ...prev,
                            [role.role_id]: {
                              sampleText:
                                prev[role.role_id]?.sampleText ??
                                project.segments.find((s) => s.role_id === role.role_id)?.tts_text ??
                                defaultSampleText,
                              lastDownloadId: prev[role.role_id]?.lastDownloadId,
                              phase,
                            },
                          }))
                        }
                        onPreview={(downloadId) =>
                          setRoleAuditions((prev) => ({
                            ...prev,
                            [role.role_id]: {
                              phase: prev[role.role_id]?.phase ?? "audition",
                              sampleText:
                                prev[role.role_id]?.sampleText ??
                                project.segments.find((s) => s.role_id === role.role_id)?.tts_text ??
                                defaultSampleText,
                              lastDownloadId: downloadId,
                            },
                          }))
                        }
                        onLocked={(binding) => {
                          setRoleBindings((prev) => ({ ...prev, [role.role_id]: binding }));
                          setRoleAuditions((prev) => ({
                            ...prev,
                            [role.role_id]: {
                              phase: "locked",
                              sampleText:
                                prev[role.role_id]?.sampleText ??
                                project.segments.find((s) => s.role_id === role.role_id)?.tts_text ??
                                defaultSampleText,
                              lastDownloadId: prev[role.role_id]?.lastDownloadId,
                            },
                          }));
                        }}
                        onUnlock={() => {
                          setRoleBindings((prev) => ({
                            ...prev,
                            [role.role_id]: { type: "default", label: defaultVoiceLabel },
                          }));
                          setRoleAuditions((prev) => ({
                            ...prev,
                            [role.role_id]: {
                              phase: "audition",
                              sampleText:
                                prev[role.role_id]?.sampleText ??
                                project.segments.find((s) => s.role_id === role.role_id)?.tts_text ??
                                defaultSampleText,
                            },
                          }));
                        }}
                      />
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="card">
            <h3>{t("studio.segments")}</h3>
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("common.role")}</th>
                  <th>{t("studio.ttsText")}</th>
                  <th>{t("common.pause")}</th>
                  <th>{t("common.actions")}</th>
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
                          disabled={!!loading}
                          onClick={() => generate("preview", [seg.segment_id])}
                        >
                          {t("studio.preview")}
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
        title={t("studio.previewQueueTitle")}
        tasks={queues.previewTasks}
        projectId={studioProjectId}
        cacheKey={audioVersion}
        disabled={!!loading}
        onRegenerate={(segmentId) => generate("preview", [segmentId])}
      />

      <SegmentTaskQueue
        title={t("studio.finalQueueTitle")}
        tasks={queues.finalTasks}
        projectId={studioProjectId}
        cacheKey={audioVersion}
        disabled={!!loading}
        onRegenerate={(segmentId) => generate("final", [segmentId])}
      />

      {studioProjectId && exportsReady && (
        <div className="card">
          <h3>{t("studio.mergedOutput")}</h3>
          <p className="status muted small">{t("pendingAudio.ephemeralHint")}</p>
          <audio controls src={`${downloadUrl(studioProjectId, "merged.mp3")}?v=${audioVersion}`} />
          <div className="actions">
            <TrackedDownloadLink
              audioKey={`${studioProjectId}:merged.mp3`}
              className="btn"
              href={audioDownloadUrl(studioProjectId, mergedLabel, "merged.mp3")}
            >
              {t("studio.downloadMerged")}
            </TrackedDownloadLink>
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
          {nativeDialogueScript && (
            <details className="collapsible-panel nested-details">
              <summary className="collapsible-summary">
                <span className="collapsible-title">{t("fish.nativeDialogueScript")}</span>
                <span className="collapsible-hint">{t("common.expand")}</span>
              </summary>
              <div className="collapsible-body">
                <pre className="mono">{nativeDialogueScript}</pre>
              </div>
            </details>
          )}
        </div>
      )}

      {loading && <p className="status">{loading}</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}