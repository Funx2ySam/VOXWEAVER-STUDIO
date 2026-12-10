import { useState } from "react";
import {
  applyRoleStyleToTts,
  formatRoleStylePrefix,
  stripRoleStylePrefix,
  type FishTTSRequest,
  type VoiceBinding,
} from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { TrackedDownloadLink } from "./TrackedDownloadLink";
import { VoiceBindingPanel } from "./VoiceBindingPanel";
import { useVoiceTrainingPoll } from "../hooks/useVoiceTrainingPoll";
import { usePendingAudioStore } from "../stores/pending-audio";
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
    },
    (message) => {
      setError(message);
      setLoading("");
      onPhaseChange("audition");
      setPendingModelId(null);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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

  return (
    <div className="role-voice-audition">
      <div className="role-voice-meta">
        <span className={`badge ${phase === "locked" ? "badge-ok" : ""}`}>{phaseLabel}</span>
      </div>

      {phase === "locked" && binding.type === "persistent_clone" ? (
        <div className="role-voice-locked">
          <p className="mono small">{binding.title}</p>
          <p className="mono small muted">{binding.model_id}</p>
          <div className="actions compact">
            <button type="button" className="btn secondary" onClick={onUnlock}>
              {t("roleVoice.unlock")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {voiceStyle && (
            <p className="status small muted">
              {t("roleVoice.styleHint", { prefix: formatRoleStylePrefix(voiceStyle) })}
            </p>
          )}
          <div className="field compact-field">
            <label>{t("roleVoice.sampleText")}</label>
            <textarea
              rows={2}
              value={sampleText}
              onChange={(e) => onSampleTextChange(e.target.value)}
              placeholder={t("roleVoice.samplePlaceholder", { name: roleName })}
            />
          </div>
          <div className="actions compact">
            <button type="button" className="btn secondary" onClick={audition} disabled={!!loading}>
              {t("roleVoice.audition")}
            </button>
            <button type="button" className="btn secondary" onClick={audition} disabled={!!loading || !lastDownloadId}>
              {t("roleVoice.regenerate")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={lockVoice}
              disabled={!!loading || !lastDownloadId || phase === "locking"}
            >
              {t("roleVoice.lockAsRoleVoice")}
            </button>
          </div>
          {lastDownloadId && (
            <>
              <p className="status muted small">{t("pendingAudio.ephemeralHint")}</p>
              <audio controls src={downloadUrl(lastDownloadId)} className="role-voice-player" />
              <TrackedDownloadLink
                audioKey={lastDownloadId}
                className="btn secondary"
                href={audioDownloadUrl(lastDownloadId, sampleText)}
              >
                {t("roleVoice.downloadAudition")}
              </TrackedDownloadLink>
            </>
          )}
        </>
      )}

      <button
        type="button"
        className="btn linkish"
        onClick={() => {
          const next = !showManual;
          setShowManual(next);
          onPhaseChange(next ? "manual" : phase === "locked" ? "locked" : "audition");
        }}
      >
        {showManual ? t("roleVoice.collapseManual") : t("roleVoice.expandManual")}
      </button>

      {showManual && (
        <VoiceBindingPanel
          apiMode="upload-first"
          compact
          binding={binding}
          onChange={(next) => {
            onBindingChange(next);
            onPhaseChange("manual");
          }}
        />
      )}

      {loading && <p className="status small">{loading}</p>}
      {error && <p className="status error small">{error}</p>}
    </div>
  );
}