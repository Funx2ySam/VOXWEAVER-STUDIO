import { useEffect, useState } from "react";
import type { AiOptimizedProject, AiOptimizeMode, FishTTSRequest } from "@voxweaver/shared";
import { EmotionToolbar } from "../components/EmotionToolbar";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useVoiceBindingState } from "../hooks/useVoiceBindingState";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";
import { synthesizeViaApi } from "../utils/tts";
import { buildFishCurl } from "../utils/curl";

export function HomePage() {
  const { t } = useI18n();
  const { deepseekModel, fishModel, defaultFishParams, load, setDeepseekModel, setFishModel } =
    useSettingsStore();
  const voice = useVoiceBindingState("home");
  const [text, setText] = useState("");
  const [optimizedText, setOptimizedText] = useState("");
  const [project, setProject] = useState<AiOptimizedProject | null>(null);
  const [aiMode, setAiMode] = useState<AiOptimizeMode>("none");
  const [customPrompt, setCustomPrompt] = useState("");
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [downloadId, setDownloadId] = useState<string | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    load().then(() => {
      setFishParams({ ...useSettingsStore.getState().defaultFishParams, text: "" });
    });
  }, [load]);

  const insertTag = (tag: string) => setOptimizedText((prev) => `${prev}${prev ? " " : ""}${tag}`);

  const runOptimize = async () => {
    setLoading(t("home.loadingOptimize"));
    setError("");
    try {
      const result = await apiFetch<{ project: AiOptimizedProject }>("/ai/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          mode: aiMode,
          custom_prompt: customPrompt,
          model: deepseekModel,
          fish_model: fishModel,
        }),
      });
      setProject(result.project);
      setOptimizedText(result.project.segments.map((s) => s.tts_text).join("\n\n"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const runTTS = async () => {
    setLoading(t("home.loadingGenerate"));
    setError("");
    const ttsText = optimizedText || text;
    try {
      const binding =
        voice.binding.type === "instant_clone" && voice.msgpackInputForDirectApi()
          ? voice.binding
          : voice.bindingForJsonApi();
      const result = await synthesizeViaApi(
        ttsText,
        binding,
        { ...fishParams, text: ttsText },
        voice.msgpackInputForDirectApi(),
        fishModel
      );
      setDownloadId(result.download_id);
      setAudioUrl(downloadUrl(result.download_id));
      usePendingAudioStore
        .getState()
        .register(result.download_id, ttsText, "home", { replaceScope: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const ttsText = optimizedText || text;
  const requestPreview = {
    fish_model: fishModel,
    text: ttsText,
    voice_binding: voice.binding,
    fish_params: { ...fishParams, text: ttsText },
  };

  return (
    <div>
      <h2>{t("home.title")}</h2>
      <div className="card">
        <div className="field">
          <label>{t("home.inputText")}</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("home.inputPlaceholder")}
          />
        </div>
        <div className="field">
          <label>{t("home.uploadTxt")}</label>
          <input
            type="file"
            accept=".txt"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                setText(await file.text());
                setOptimizedText("");
                setProject(null);
              }
            }}
          />
        </div>
        <div className="grid-3">
          <div className="field">
            <label>{t("home.aiMode")}</label>
            <select value={aiMode} onChange={(e) => setAiMode(e.target.value as AiOptimizeMode)}>
              <option value="none">{t("home.aiModeNone")}</option>
              <option value="light">{t("home.aiModeLight")}</option>
              <option value="expressive">{t("home.aiModeExpressive")}</option>
              <option value="narration">{t("home.aiModeNarration")}</option>
              <option value="multi_role">{t("home.aiModeMultiRole")}</option>
              <option value="custom">{t("home.aiModeCustom")}</option>
            </select>
          </div>
          <VoiceBindingPanel
            compact
            apiMode="direct"
            binding={voice.binding}
            onChange={voice.setBinding}
            onMsgpackInput={voice.setMsgpackInput}
          />
          <div className="field">
            <label>{t("home.deepseekModel")}</label>
            <select value={deepseekModel} onChange={(e) => setDeepseekModel(e.target.value)}>
              <option value="deepseek-v4-flash">deepseek-v4-flash</option>
              <option value="deepseek-v4-pro">deepseek-v4-pro</option>
            </select>
          </div>
        </div>
        <FishModelSelect value={fishModel} onChange={setFishModel} />
        {aiMode === "custom" && (
          <div className="field">
            <label>{t("home.customPrompt")}</label>
            <textarea value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} />
          </div>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={runOptimize} disabled={!text || !!loading}>
            {t("home.aiOptimize")}
          </button>
          <button type="button" className="btn" onClick={runTTS} disabled={!ttsText || !!loading}>
            {t("home.previewGenerate")}
          </button>
        </div>
        {(loading || error) && (
          <div className="action-feedback" role="status" aria-live="polite">
            {loading && <p className="status">{loading}</p>}
            {error && <p className="status error">{error}</p>}
          </div>
        )}
      </div>

      <div className="card">
        <h3>{t("home.optimizedTtsText")}</h3>
        <EmotionToolbar onInsert={insertTag} fishModel={fishModel} />
        <div className="field">
          <textarea
            className="textarea-lg"
            value={optimizedText}
            onChange={(e) => setOptimizedText(e.target.value)}
          />
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn secondary"
            onClick={() => {
              const blob = new Blob([optimizedText || text], { type: "text/plain" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "optimized.txt";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            {t("home.downloadOptimizedText")}
          </button>
        </div>
      </div>

      <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />

      {audioUrl && (
        <div className="card">
          <h3>{t("home.player")}</h3>
          <p className="status muted small">{t("pendingAudio.ephemeralHint")}</p>
          <audio controls src={audioUrl} />
          {downloadId && (
            <div className="actions">
              <TrackedDownloadLink
                audioKey={downloadId}
                className="btn"
                href={audioDownloadUrl(downloadId, ttsText, undefined, fishParams.format ?? "mp3")}
              >
                {t("home.downloadAudio")}
              </TrackedDownloadLink>
            </div>
          )}
        </div>
      )}

      {project && (
        <details className="card collapsible-panel">
          <summary className="collapsible-summary">
            <span className="collapsible-title">{t("home.aiProject")}</span>
            <span className="collapsible-hint">{t("common.expand")}</span>
          </summary>
          <div className="collapsible-body">
            <p>{project.summary}</p>
            <pre className="mono">{JSON.stringify(project, null, 2)}</pre>
          </div>
        </details>
      )}

      <details className="card collapsible-panel">
        <summary className="collapsible-summary">
          <span className="collapsible-title">{t("home.requestPreview")}</span>
          <span className="collapsible-hint">{t("common.expand")}</span>
        </summary>
        <div className="collapsible-body">
          <pre className="mono">{JSON.stringify(requestPreview, null, 2)}</pre>
          <div className="actions">
            <button
              type="button"
              className="btn secondary"
              onClick={() =>
                navigator.clipboard.writeText(
                  buildFishCurl(
                    ttsText,
                    fishParams,
                    voice.binding.type === "reference_id"
                      ? voice.binding.reference_id
                      : voice.binding.type === "persistent_clone"
                        ? voice.binding.model_id
                        : undefined,
                    fishModel
                  )
                )
              }
            >
              {t("common.copyCurl")}
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}