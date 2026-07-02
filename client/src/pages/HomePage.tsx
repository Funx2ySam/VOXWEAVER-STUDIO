import { useEffect, useState } from "react";
import type { AiOptimizedProject, AiOptimizeMode, FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { EmotionToolbar } from "../components/EmotionToolbar";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, downloadUrl } from "../utils/api";
import { useInstantCloneFiles } from "../hooks/useInstantCloneFiles";
import { synthesizeViaApi } from "../utils/tts";
import { buildFishCurl } from "../utils/curl";

export function HomePage() {
  const { deepseekModel, defaultFishParams, load, setDeepseekModel } = useSettingsStore();
  const [text, setText] = useState("");
  const [optimizedText, setOptimizedText] = useState("");
  const [project, setProject] = useState<AiOptimizedProject | null>(null);
  const [aiMode, setAiMode] = useState<AiOptimizeMode>("none");
  const [customPrompt, setCustomPrompt] = useState("");
  const [fishParams, setFishParams] = useState<FishTTSRequest>({ ...defaultFishParams, text: "" });
  const [voiceBinding, setVoiceBinding] = useState<VoiceBinding>({ type: "default", label: "Default Fish Voice" });
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [downloadId, setDownloadId] = useState<string | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const { setMsgpackFiles, getMsgpackInput, clearMsgpackFiles } = useInstantCloneFiles();

  useEffect(() => {
    load().then(() => {
      setFishParams({ ...useSettingsStore.getState().defaultFishParams, text: "" });
    });
  }, [load]);

  const insertTag = (tag: string) => setOptimizedText((prev) => `${prev}${prev ? " " : ""}${tag}`);

  const runOptimize = async () => {
    setLoading("AI optimizing...");
    setError("");
    try {
      const result = await apiFetch<{ project: AiOptimizedProject }>("/ai/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, mode: aiMode, custom_prompt: customPrompt, model: deepseekModel }),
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
    setLoading("Generating audio...");
    setError("");
    const ttsText = optimizedText || text;
    try {
      const result = await synthesizeViaApi(
        ttsText,
        voiceBinding,
        { ...fishParams, text: ttsText },
        getMsgpackInput()
      );
      setDownloadId(result.download_id);
      setAudioUrl(downloadUrl(result.download_id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading("");
    }
  };

  const ttsText = optimizedText || text;
  const requestPreview = {
    text: ttsText,
    voice_binding: voiceBinding,
    fish_params: { ...fishParams, text: ttsText },
  };

  return (
    <div>
      <h2>Text Input Workspace</h2>
      <div className="card">
        <div className="field">
          <label>Input text</label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste text..." />
        </div>
        <div className="field">
          <label>Upload .txt</label>
          <input
            type="file"
            accept=".txt"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setText(await file.text());
            }}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label>AI optimization mode</label>
            <select value={aiMode} onChange={(e) => setAiMode(e.target.value as AiOptimizeMode)}>
              <option value="none">No optimization</option>
              <option value="light">Light</option>
              <option value="expressive">Expressive</option>
              <option value="narration">Narration</option>
              <option value="multi_role">Multi-role split</option>
              <option value="custom">Custom prompt</option>
            </select>
          </div>
          <div className="field">
            <label>DeepSeek model</label>
            <select value={deepseekModel} onChange={(e) => setDeepseekModel(e.target.value)}>
              <option value="deepseek-v4-flash">deepseek-v4-flash</option>
              <option value="deepseek-v4-pro">deepseek-v4-pro</option>
            </select>
          </div>
        </div>
        {aiMode === "custom" && (
          <div className="field">
            <label>Custom prompt</label>
            <textarea value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} />
          </div>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={runOptimize} disabled={!text || !!loading}>
            AI Optimize
          </button>
          <button type="button" className="btn secondary" onClick={runTTS} disabled={!ttsText || !!loading}>
            Preview / Generate Audio
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Optimized / TTS Text</h3>
        <EmotionToolbar onInsert={insertTag} />
        <textarea value={optimizedText} onChange={(e) => setOptimizedText(e.target.value)} />
        <div className="actions">
          <button
            type="button"
            className="btn secondary"
            onClick={() => {
              const blob = new Blob([optimizedText || text], { type: "text/plain" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "optimized.txt";
              a.click();
            }}
          >
            Download optimized text
          </button>
        </div>
      </div>

      <VoiceBindingPanel
        binding={voiceBinding}
        onChange={(b) => {
          if (b.type !== "instant_clone") clearMsgpackFiles();
          setVoiceBinding(b);
        }}
        onMsgpackFiles={setMsgpackFiles}
      />
      <FishParamsPanel params={fishParams} onChange={setFishParams} />

      <div className="card">
        <h3>Request preview</h3>
        <pre className="mono">{JSON.stringify(requestPreview, null, 2)}</pre>
        <button
          type="button"
          className="btn secondary"
          onClick={() =>
            navigator.clipboard.writeText(
              buildFishCurl(
                ttsText,
                fishParams,
                voiceBinding.type === "reference_id" ? voiceBinding.reference_id : undefined
              )
            )
          }
        >
          Copy curl
        </button>
      </div>

      {audioUrl && (
        <div className="card">
          <h3>Player</h3>
          <audio controls src={audioUrl} />
          {downloadId && (
            <div className="actions">
              <a className="btn" href={downloadUrl(downloadId)}>
                Download audio
              </a>
            </div>
          )}
        </div>
      )}

      {project && (
        <div className="card">
          <h3>AI Project</h3>
          <p>{project.summary}</p>
          <pre className="mono">{JSON.stringify(project, null, 2)}</pre>
        </div>
      )}

      {loading && <p className="status">{loading}</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}