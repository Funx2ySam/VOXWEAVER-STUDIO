import { useEffect, useMemo, useState } from "react";
import type {
  AiOptimizedProject,
  FishTTSRequest,
  ProjectCoverageReport,
  VoiceBinding,
} from "@voxweaver/shared";
import { buildProjectCoverageReport, defaultFishParams } from "@voxweaver/shared";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Clock,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Loader2,
  Play,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { SegmentTaskQueue } from "../components/SegmentTaskQueue";
import { RoleVoiceAudition, type RoleVoicePhase } from "../components/RoleVoiceAudition";
import { useSegmentTaskQueues } from "../hooks/useSegmentTaskQueues";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import {
  AudioPlayer,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
} from "../components/ui";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { usePlayerStore } from "../stores/player";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";

const STUDIO_DRAFT_KEY = "voxweaver.studio.draft";

const ROLE_ACCENTS = [
  { border: "border-l-violet-500", dot: "bg-violet-400", pill: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
  { border: "border-l-cyan-500", dot: "bg-cyan-400", pill: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
  { border: "border-l-amber-500", dot: "bg-amber-400", pill: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  { border: "border-l-emerald-500", dot: "bg-emerald-400", pill: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  { border: "border-l-rose-500", dot: "bg-rose-400", pill: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  { border: "border-l-sky-500", dot: "bg-sky-400", pill: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
];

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
  const playTrack = usePlayerStore((s) => s.playTrack);
  const defaultVoiceLabel = t("common.defaultFishVoice");
  const defaultSampleText = t("studio.defaultSampleText");

  const [splitModel, setSplitModel] = useState("deepseek-v4-pro");
  const [autoReview, setAutoReview] = useState(false);
  const [synthesisStrategy, setSynthesisStrategy] = useState<"segmented" | "native_dialogue">(
    "segmented"
  );
  const [roleFishModels, setRoleFishModels] = useState<Record<string, string>>({});
  const [nativeDialogueScript, setNativeDialogueScript] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<{
    before?: ProjectCoverageReport;
    after?: ProjectCoverageReport;
  } | null>(null);
  const queues = useSegmentTaskQueues();
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(STUDIO_DRAFT_KEY) ?? "";
    } catch {
      return "";
    }
  });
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

  useEffect(() => {
    try {
      if (text) localStorage.setItem(STUDIO_DRAFT_KEY, text);
      else localStorage.removeItem(STUDIO_DRAFT_KEY);
    } catch {
      // ignore storage quota errors
    }
  }, [text]);

  const roleColorMap = useMemo(() => {
    const map: Record<string, (typeof ROLE_ACCENTS)[number]> = {};
    (project?.roles ?? []).forEach((role, idx) => {
      map[role.role_id] = ROLE_ACCENTS[idx % ROLE_ACCENTS.length];
    });
    return map;
  }, [project?.roles]);

  const sortedSegments = useMemo(
    () => (project?.segments ? project.segments.slice().sort((a, b) => a.order - b.order) : []),
    [project?.segments]
  );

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
      toast.success(
        `${result.project.roles.length} roles · ${result.project.segments.length} segments`
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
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
      toast.success(t("studio.aiReview"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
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
      const nextVersion = audioVersion + 1;
      setAudioVersion(nextVersion);
      if (result.tasks.length > 0) {
        queues.upsertTasks(mode, result.tasks);
      }
      setNativeDialogueScript(result.native_dialogue_script ?? null);

      const pending = usePendingAudioStore.getState();
      for (const task of result.tasks) {
        if (task.status === "success") {
          pending.register(`${projectId}:${task.segment_id}`, task.tts_text, "studio", {
            reset: true,
          });
        }
      }
      if (mode === "final" && result.exports) {
        pending.register(`${projectId}:merged.mp3`, mergedLabel, "studio", { reset: true });
        setExportsReady(true);
        playTrack({
          url: `${downloadUrl(projectId, "merged.mp3")}?v=${nextVersion}`,
          title: t("studio.mergedOutput"),
          subtitle: `${project.roles.length} roles · ${project.segments.length} segments`,
          downloadHref: audioDownloadUrl(projectId, mergedLabel, "merged.mp3"),
          audioKey: `${projectId}:merged.mp3`,
        });
        toast.success(t("studio.mergedOutput"));
      } else if (mode === "final" && result.merge_error) {
        setExportsReady(false);
        setError(result.merge_error);
        toast.error(result.merge_error);
      } else {
        toast.success(modeLabel);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--foreground)]">
            <Clapperboard className="h-5 w-5 text-[var(--primary)]" />
            {t("studio.title")}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
            {studioProjectId && (
              <Badge variant="outline" className="font-mono text-[10px]">
                {t("studio.studioProject", { id: studioProjectId })}
              </Badge>
            )}
            {project && (
              <span>
                {project.roles.length} roles · {project.segments.length} segments
              </span>
            )}
          </div>
        </div>
        {loading && (
          <Badge variant="info" className="gap-1.5 px-3 py-1 text-xs">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {loading}
          </Badge>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Top Split Workspace: Script Input (8 cols) + Director Controls (4 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Long Script Canvas */}
        <div className="space-y-4 lg:col-span-8">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm">{t("studio.longText")}</CardTitle>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {text.length} chars
                  </span>
                  {text && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setText("")}
                      className="h-6 px-2 text-[11px] text-[var(--muted-foreground)] hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                rows={10}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your story, podcast transcript, or dialogue script here..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 text-sm leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none"
              />

              {/* Coverage Report Banner */}
              {coverage && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    coverage.before?.likely_incomplete && !coverage.after
                      ? "border-amber-500/30 bg-amber-500/10"
                      : "border-emerald-500/25 bg-emerald-500/5"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
                    {coverage.before?.likely_incomplete && !coverage.after ? (
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>{t("studio.coverageCheck")}</span>
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)]">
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
                    <ul className="list-disc space-y-1 pl-4 text-xs text-amber-300">
                      {project.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />
        </div>

        {/* Right: Director Control Rack */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="sticky top-6">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Wand2 className="h-4 w-4 text-[var(--primary)]" />
                Director Controls
              </CardTitle>
              <CardDescription className="text-xs">
                Split roles, review coverage, and render queues
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  {t("studio.splitModel")}
                </label>
                <select
                  value={splitModel}
                  onChange={(e) => setSplitModel(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="deepseek-v4-pro">{t("studio.splitModelPro")}</option>
                  <option value="deepseek-v4-flash">{t("studio.splitModelFlash")}</option>
                </select>
              </div>

              <FishModelSelect value={fishModel} onChange={setFishModel} />

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  {t("fish.strategyLabel")}
                </label>
                <select
                  value={synthesisStrategy}
                  onChange={(e) =>
                    setSynthesisStrategy(e.target.value as "segmented" | "native_dialogue")
                  }
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="segmented">{t("fish.strategySegmented")}</option>
                  <option value="native_dialogue">{t("fish.strategyNativeDialogue")}</option>
                </select>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--background)]/50 px-3 py-2">
                <span className="text-xs text-[var(--foreground)]">{t("studio.autoReview")}</span>
                <Switch checked={autoReview} onCheckedChange={setAutoReview} />
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <Button
                  onClick={splitRoles}
                  disabled={!text.trim() || !!loading}
                  className="w-full gap-2"
                >
                  {loading === t("studio.loadingSplit") ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {t("studio.splitRoles")}
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={runReview}
                    disabled={!project || !!loading}
                    className="text-xs"
                  >
                    {t("studio.aiReview")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => generate("preview")}
                    disabled={!project || !!loading}
                    className="gap-1 text-xs"
                  >
                    <Play className="h-3 w-3" />
                    {t("studio.previewQueue")}
                  </Button>
                </div>

                <Button
                  variant="default"
                  onClick={() => generate("final")}
                  disabled={!project || !!loading}
                  className="w-full gap-2 bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  <Film className="h-4 w-4" />
                  {t("studio.finalQueue")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Merged Master Output */}
      {studioProjectId && exportsReady && (
        <Card className="border-emerald-500/35 bg-emerald-500/5">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                {t("studio.mergedOutput")}
              </CardTitle>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                {t("pendingAudio.ephemeralHint")}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <AudioPlayer
              src={`${downloadUrl(studioProjectId, "merged.mp3")}?v=${audioVersion}`}
              title={t("studio.mergedOutput")}
              downloadHref={audioDownloadUrl(studioProjectId, mergedLabel, "merged.mp3")}
            />

            <div className="flex flex-wrap items-center gap-2">
              <TrackedDownloadLink
                audioKey={`${studioProjectId}:merged.mp3`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90"
                href={audioDownloadUrl(studioProjectId, mergedLabel, "merged.mp3")}
              >
                <Download className="h-3.5 w-3.5" />
                {t("studio.downloadMerged")}
              </TrackedDownloadLink>
              <a
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]/80"
                href={downloadUrl(studioProjectId, "project.json")}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                project.json
              </a>
              <a
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]/80"
                href={downloadUrl(studioProjectId, "optimized-script.txt")}
              >
                <FileText className="h-3.5 w-3.5" />
                optimized-script.txt
              </a>
              <a
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]/80"
                href={downloadUrl(studioProjectId, "segments.csv")}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                segments.csv
              </a>
              <a
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]/80"
                href={downloadUrl(studioProjectId, "all-segments.zip")}
              >
                <Archive className="h-3.5 w-3.5" />
                all-segments.zip
              </a>
            </div>

            {nativeDialogueScript && (
              <details className="group rounded-lg border border-[var(--border)] bg-[var(--background)]/60">
                <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                  <span>{t("fish.nativeDialogueScript")}</span>
                  <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-[var(--border)] p-3">
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--muted-foreground)]">
                    {nativeDialogueScript}
                  </pre>
                </div>
              </details>
            )}
          </CardContent>
        </Card>
      )}

      {/* Cast & Roles Grid */}
      {project && (
        <>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--foreground)]">
                <Users className="h-4 w-4 text-[var(--primary)]" />
                {t("studio.roles")}
                <Badge variant="secondary" className="text-xs">
                  {project.roles.length}
                </Badge>
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {project.roles.map((role) => {
                const accent = roleColorMap[role.role_id] ?? ROLE_ACCENTS[0];
                const currentBinding = roleBindings[role.role_id];
                const lockedTitle =
                  currentBinding?.type === "persistent_clone" ? currentBinding.title : undefined;

                return (
                  <Card
                    key={role.role_id}
                    className={`border-l-4 ${accent.border} overflow-hidden`}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`h-2.5 w-2.5 rounded-full ${accent.dot}`} />
                            <CardTitle className="text-sm">{role.role_name}</CardTitle>
                            <Badge variant="outline" className="text-[10px]">
                              {role.role_type}
                            </Badge>
                          </div>
                          {role.suggested_voice_style && (
                            <p className="text-xs text-[var(--muted-foreground)]">
                              {role.suggested_voice_style}
                            </p>
                          )}
                        </div>

                        {/* Per-role Fish model override */}
                        <select
                          value={roleFishModels[role.role_id] ?? ""}
                          disabled={synthesisStrategy === "native_dialogue"}
                          onChange={(e) =>
                            setRoleFishModels((prev) => ({
                              ...prev,
                              [role.role_id]: e.target.value,
                            }))
                          }
                          className="h-7 max-w-[180px] rounded-md border border-[var(--border)] bg-[var(--background)] px-2 text-[11px] text-[var(--foreground)] disabled:opacity-50"
                        >
                          <option value="">
                            {t("fish.useProjectDefault", { model: fishModel })}
                          </option>
                          {fishModelSpecs.map((spec) => (
                            <option key={spec.id} value={spec.id}>
                              {spec.label} ({spec.id})
                            </option>
                          ))}
                        </select>
                      </div>
                    </CardHeader>
                    <CardContent>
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
                        binding={currentBinding ?? { type: "default", label: defaultVoiceLabel }}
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
                                project.segments.find((s) => s.role_id === role.role_id)
                                  ?.tts_text ??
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
                                project.segments.find((s) => s.role_id === role.role_id)
                                  ?.tts_text ??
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
                                project.segments.find((s) => s.role_id === role.role_id)
                                  ?.tts_text ??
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
                                project.segments.find((s) => s.role_id === role.role_id)
                                  ?.tts_text ??
                                defaultSampleText,
                            },
                          }));
                        }}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Script Timeline */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Film className="h-4 w-4 text-[var(--primary)]" />
                  {t("studio.segments")}
                  <Badge variant="secondary" className="text-xs">
                    {sortedSegments.length}
                  </Badge>
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {sortedSegments.map((seg) => {
                const accent = roleColorMap[seg.role_id] ?? ROLE_ACCENTS[0];
                return (
                  <div
                    key={seg.segment_id}
                    className={`rounded-xl border border-[var(--border)] border-l-4 ${accent.border} bg-[var(--background)]/50 p-3 space-y-2`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--muted-foreground)]">
                          #{seg.order}
                        </span>
                        <select
                          value={seg.role_id}
                          onChange={(e) => {
                            const nextRoleId = e.target.value;
                            const nextRole = project.roles.find((r) => r.role_id === nextRoleId);
                            if (!nextRole) return;
                            setProject((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    segments: prev.segments.map((s) =>
                                      s.segment_id === seg.segment_id
                                        ? {
                                            ...s,
                                            role_id: nextRole.role_id,
                                            role_name: nextRole.role_name,
                                          }
                                        : s
                                    ),
                                  }
                                : prev
                            );
                          }}
                          className={`h-7 rounded-full border px-2.5 text-xs font-medium focus:outline-none ${accent.pill}`}
                        >
                          {project.roles.map((r) => (
                            <option
                              key={r.role_id}
                              value={r.role_id}
                              className="bg-[var(--card)] text-[var(--foreground)]"
                            >
                              {r.role_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-[11px] text-[var(--muted-foreground)]">
                          <Clock className="h-3 w-3" />
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            step={50}
                            value={seg.pause_after_ms ?? 0}
                            onChange={(e) => {
                              const ms = Math.max(0, Number(e.target.value) || 0);
                              setProject((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      segments: prev.segments.map((s) =>
                                        s.segment_id === seg.segment_id
                                          ? { ...s, pause_after_ms: ms }
                                          : s
                                      ),
                                    }
                                  : prev
                              );
                            }}
                            className="w-14 bg-transparent text-right font-mono text-xs text-[var(--foreground)] focus:outline-none"
                          />
                          <span>ms</span>
                        </label>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!!loading}
                          onClick={() => generate("preview", [seg.segment_id])}
                          className="h-7 gap-1 text-xs"
                        >
                          <Play className="h-3 w-3" />
                          {t("studio.preview")}
                        </Button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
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
                      className="w-full rounded-lg border border-[var(--border)]/80 bg-[var(--card)] px-3 py-2 text-sm leading-relaxed text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                    />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}

      {/* Segment Task Queues */}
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
    </div>
  );
}
