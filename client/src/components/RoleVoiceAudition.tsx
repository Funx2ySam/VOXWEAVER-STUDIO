import { useState } from "react";
import {
  applyRoleStyleToTts,
  formatRoleStylePrefix,
  stripRoleStylePrefix,
  type FishTTSRequest,
  type VoiceBinding,
} from "@voxweaver/shared";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "../i18n";
import { TrackedDownloadLink } from "./TrackedDownloadLink";
import { VoiceBindingPanel } from "./VoiceBindingPanel";
import { AudioPlayer, Badge, Button } from "./ui";
import { useVoiceTrainingPoll } from "../hooks/useVoiceTrainingPoll";
import { usePendingAudioStore } from "../stores/pending-audio";
import { usePlayerStore } from "../stores/player";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";
import { synthesizeViaApi } from "../utils/tts";

export type RoleVoicePhase = "audition" | "locking" | "locked" | "manual";

type Props = {
  roleId: string;
  roleName: string;
  voiceStyle?: string;
  sampleText: string;
  fishParams: FishTTSRequest;
  fishModel?: string;
  binding: VoiceBinding;
  phase: RoleVoicePhase;
  lastDownloadId?: string;
  lockedTitle?: string;
  onSampleTextChange: (text: string) => void;
  onBindingChange: (binding: VoiceBinding) => void;
  onPhaseChange: (phase: RoleVoicePhase) => void;
  onPreview: (downloadId: string) => void;
  onLocked: (binding: VoiceBinding & { type: "persistent_clone" }) => void;
  onUnlock: () => void;
};

export function RoleVoiceAudition({
  roleId,
  roleName,
  voiceStyle,
  sampleText,
  fishParams,
  fishModel,
  binding,
  phase,
  lastDownloadId,
  lockedTitle,
  onSampleTextChange,
  onBindingChange,
  onPhaseChange,
  onPreview,
  onLocked,
  onUnlock,
}: Props) {
  const { t } = useI18n();
  const playTrack = usePlayerStore((s) => s.playTrack);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [trainingState, setTrainingState] = useState("");
  const [pendingModelId, setPendingModelId] = useState<string | null>(null);
  const [pendingTitle, setPendingTitle] = useState<string | null>(null);
  const [auditionedText, setAuditionedText] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(phase === "manual");

  const lockingModelId = phase === "locking" ? pendingModelId : null;

  useVoiceTrainingPoll(
    lockingModelId,
    setTrainingState,
    (voice) => {
      if (!voice._id) return;
      const resolvedTitle = pendingTitle ?? lockedTitle ?? `${roleName} · VoxWeaver`;
      onLocked({
        type: "persistent_clone",
        model_id: voice._id,
        title: resolvedTitle,
        state: "trained",
        label: resolvedTitle,
      });
      onPhaseChange("locked");
      setPendingModelId(null);
      setPendingTitle(null);
      setLoading("");
      toast.success(`${roleName}: ${t("roleVoice.locked")}`);
    },
    (message) => {
      setError(message);
      setLoading("");
      onPhaseChange("audition");
      setPendingModelId(null);
      toast.error(message);
    }
  );

  const audition = async () => {
    if (!sampleText.trim()) {
      setError(t("roleVoice.enterSampleText"));
      return;
    }
    setLoading(t("roleVoice.generatingAudition"));
    setError("");
    try {
      const ttsText = applyRoleStyleToTts(sampleText, voiceStyle);
      const result = await synthesizeViaApi(
        ttsText,
        { type: "default", label: t("common.defaultFishVoice") },
        fishParams,
        undefined,
        fishModel
      );
      const store = usePendingAudioStore.getState();
      if (lastDownloadId) store.unregister(lastDownloadId);
      store.register(result.download_id, sampleText, "studio", { reset: true });
      setAuditionedText(sampleText);
      onPreview(result.download_id);
      onBindingChange({ type: "default", label: t("common.defaultFishVoice") });
      if (phase !== "manual") onPhaseChange("audition");
      playTrack({
        url: downloadUrl(result.download_id),
        title: `${roleName} · Audition`,
        subtitle: sampleText.slice(0, 60),
        downloadHref: audioDownloadUrl(result.download_id, sampleText),
        audioKey: result.download_id,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  const lockVoice = async () => {
    if (!lastDownloadId) {
      setError(t("roleVoice.previewBeforeLock"));
      return;
    }
    const transcriptSource = auditionedText ?? sampleText;
    if (!transcriptSource.trim()) {
      setError(t("roleVoice.sampleRequired"));
      return;
    }
    const title = `${roleName} · VoxWeaver`;
    setLoading(t("roleVoice.creatingClone"));
    setError("");
    try {
      const result = await apiFetch<{ _id?: string; state?: string }>("/voices/create-from-sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          download_id: lastDownloadId,
          title,
          transcript: stripRoleStylePrefix(transcriptSource),
          description: `Locked role voice for ${roleName} (${roleId})`,
          role_id: roleId,
          role_name: roleName,
          voice_style: voiceStyle,
          audition_download_id: lastDownloadId,
        }),
      });
      if (!result._id) throw new Error(t("roleVoice.noModelId"));
      setPendingModelId(result._id);
      setPendingTitle(title);
      setTrainingState(result.state ?? "training");
      onPhaseChange("locking");
      if (result.state === "trained") {
        onLocked({
          type: "persistent_clone",
          model_id: result._id,
          title,
          state: "trained",
          label: title,
        });
        onPhaseChange("locked");
        toast.success(`${roleName}: ${t("roleVoice.locked")}`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  const phaseLabel =
    phase === "locked"
      ? t("roleVoice.locked")
      : phase === "locking"
        ? t("roleVoice.training", { state: trainingState || "..." })
        : phase === "manual"
          ? t("roleVoice.manual")
          : t("roleVoice.auditioning");

  const phaseVariant =
    phase === "locked"
      ? "success"
      : phase === "locking"
        ? "warning"
        : phase === "manual"
          ? "info"
          : "secondary";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Badge variant={phaseVariant} className="gap-1 text-[10px]">
          {phase === "locked" && <Lock className="h-2.5 w-2.5" />}
          {phase === "locking" && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
          {phaseLabel}
        </Badge>
        <button
          type="button"
          onClick={() => {
            const next = !showManual;
            setShowManual(next);
            onPhaseChange(next ? "manual" : phase === "locked" ? "locked" : "audition");
          }}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <SlidersHorizontal className="h-3 w-3" />
          {showManual ? t("roleVoice.collapseManual") : t("roleVoice.expandManual")}
          {showManual ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {phase === "locked" && binding.type === "persistent_clone" ? (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-[var(--foreground)]">
                {binding.title}
              </div>
              <div className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                {binding.model_id}
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={onUnlock} className="h-7 gap-1 text-xs">
              <Unlock className="h-3 w-3" />
              {t("roleVoice.unlock")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {voiceStyle && (
            <div className="rounded-md bg-[var(--secondary)]/60 px-2.5 py-1 font-mono text-[11px] text-[var(--muted-foreground)]">
              {t("roleVoice.styleHint", { prefix: formatRoleStylePrefix(voiceStyle) })}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--muted-foreground)]">
              {t("roleVoice.sampleText")}
            </label>
            <textarea
              rows={2}
              value={sampleText}
              onChange={(e) => onSampleTextChange(e.target.value)}
              placeholder={t("roleVoice.samplePlaceholder", { name: roleName })}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={audition}
              disabled={!!loading}
              className="h-7 gap-1 text-xs"
            >
              {loading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Play className="h-3 w-3" />
              )}
              {t("roleVoice.audition")}
            </Button>
            {lastDownloadId && (
              <Button
                size="sm"
                variant="ghost"
                onClick={audition}
                disabled={!!loading}
                className="h-7 gap-1 text-xs"
              >
                <RefreshCw className="h-3 w-3" />
                {t("roleVoice.regenerate")}
              </Button>
            )}
            <Button
              size="sm"
              onClick={lockVoice}
              disabled={!!loading || !lastDownloadId || phase === "locking"}
              className="ml-auto h-7 gap-1 text-xs"
            >
              <Lock className="h-3 w-3" />
              {t("roleVoice.lockAsRoleVoice")}
            </Button>
          </div>

          {lastDownloadId && (
            <div className="space-y-1.5 rounded-lg border border-[var(--border)]/70 bg-[var(--background)]/50 p-2">
              <AudioPlayer
                src={downloadUrl(lastDownloadId)}
                compact
                title={`${roleName} · Audition`}
              />
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] text-[var(--muted-foreground)]">
                  {t("pendingAudio.ephemeralHint")}
                </span>
                <TrackedDownloadLink
                  audioKey={lastDownloadId}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                  href={audioDownloadUrl(lastDownloadId, sampleText)}
                >
                  <Download className="h-3 w-3" />
                  {t("roleVoice.downloadAudition")}
                </TrackedDownloadLink>
              </div>
            </div>
          )}
        </div>
      )}

      {showManual && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)]/40 p-3">
          <VoiceBindingPanel
            apiMode="upload-first"
            compact
            binding={binding}
            onChange={(next) => {
              onBindingChange(next);
              onPhaseChange("manual");
            }}
          />
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
          <Loader2 className="h-3 w-3 animate-spin" />
          {loading}
        </div>
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}
    </div>
  );
}
