import { useEffect, useRef, useState } from "react";
import {
  Code2,
  Copy,
  Download,
  FileText,
  Loader2,
  Mic,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import type { AiOptimizedProject, AiOptimizeMode, FishTTSRequest } from "@voxweaver/shared";
import { EmotionToolbar } from "../components/EmotionToolbar";
import { FishModelSelect } from "../components/FishModelSelect";
import { FishParamsPanel } from "../components/FishParamsPanel";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import { AudioPlayer } from "../components/ui/AudioPlayer";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { VoiceBindingPanel } from "../components/VoiceBindingPanel";
import { useVoiceBindingState } from "../hooks/useVoiceBindingState";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { usePlayerStore } from "../stores/player";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";
import { buildFishCurl } from "../utils/curl";
import { synthesizeViaApi } from "../utils/tts";

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function HomePage() {
  const { t, locale } = useI18n();
  const zh = locale === "zh";
  const { deepseekModel, fishModel, defaultFishParams, load, setDeepseekModel, setFishModel } =
    useSettingsStore();
  const playTrack = usePlayerStore((s) => s.playTrack);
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

  const ttsTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    load().then(() => {
      setFishParams({ ...useSettingsStore.getState().defaultFishParams, text: "" });
    });
  }, [load]);

  const insertTag = (tag: string) => {
    const el = ttsTextareaRef.current;
    const base = optimizedText || text;

    if (!el) {
      setOptimizedText(`${base}${base ? " " : ""}${tag}`);
      return;
    }

    const start = el.selectionStart ?? base.length;
    const end = el.selectionEnd ?? base.length;
    const selected = base.slice(start, end);

    let insertion = tag;
    if (tag.includes("...") && selected) {
      insertion = tag.replace("...", selected);
    } else if (!tag.includes("...")) {
      const needsSpaceBefore = start > 0 && !/\s$/.test(base.slice(0, start));
      const needsSpaceAfter = end < base.length && !/^\s/.test(base.slice(end));
      insertion = `${needsSpaceBefore ? " " : ""}${tag}${needsSpaceAfter ? " " : ""}`;
    }

    const next = base.slice(0, start) + insertion + base.slice(end);
    setOptimizedText(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + insertion.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleTxtFile = async (file: File | undefined) => {
    if (!file) return;
    const content = await file.text();
    setText(content);
    setOptimizedText("");
    setProject(null);
    toast.success(zh ? `已载入 ${file.name}` : `Loaded ${file.name}`);
  };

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
      toast.success(zh ? "AI 文本优化完成" : "AI text optimization complete");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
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
      const url = downloadUrl(result.download_id);
      const ext = fishParams.format ?? "mp3";
      const dlHref = audioDownloadUrl(result.download_id, ttsText, undefined, ext);
      setDownloadId(result.download_id);
      setAudioUrl(url);
      usePendingAudioStore
        .getState()
        .register(result.download_id, ttsText, "home", { replaceScope: true });

      if (ext !== "pcm") {
        playTrack({
          url,
          title: ttsText.slice(0, 48) || (zh ? "工作台音频" : "Workspace Audio"),
          subtitle: `${fishModel} · ${ext.toUpperCase()}`,
          downloadHref: dlHref,
          audioKey: result.download_id,
        });
      }
      toast.success(zh ? "音频生成完成" : "Audio generated");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading("");
    }
  };

  const ttsText = optimizedText || text;
  const activeDownloadHref = downloadId
    ? audioDownloadUrl(downloadId, ttsText, undefined, fishParams.format ?? "mp3")
    : undefined;
  const requestPreview = {
    fish_model: fishModel,
    text: ttsText,
    voice_binding: voice.binding,
    fish_params: { ...fishParams, text: ttsText },
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-xl font-bold tracking-tight">
            <Mic className="h-5 w-5 text-[var(--cyan)]" />
            {t("home.title")}
          </h2>
          <p className="mt-1 mb-0 text-xs text-[var(--text-muted)]">
            {zh
              ? "输入文本、插入情绪/导演标签并选择 Fish 模型与音色，一键试听与导出。"
              : "Author text, insert emotion/director tags, pick Fish engine & voice, and synthesize."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="cyan">{fishModel}</Badge>
          <Badge variant="outline">
            {ttsText.length} {zh ? "字" : "chars"} · {utf8ByteLength(ttsText)} B
          </Badge>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left Column: Authoring Canvas */}
        <div className="space-y-4 xl:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--cyan)]" />
                {t("home.inputText")}
              </CardTitle>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt"
                  className="hidden"
                  onChange={(e) => {
                    void handleTxtFile(e.target.files?.[0]);
                    e.currentTarget.value = "";
                  }}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t("home.uploadTxt")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="field mb-0">
                <textarea
                  className="min-h-[130px]"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t("home.inputPlaceholder")}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="field mb-0">
                  <label>{t("home.aiMode")}</label>
                  <select
                    value={aiMode}
                    onChange={(e) => setAiMode(e.target.value as AiOptimizeMode)}
                  >
                    <option value="none">{t("home.aiModeNone")}</option>
                    <option value="light">{t("home.aiModeLight")}</option>
                    <option value="expressive">{t("home.aiModeExpressive")}</option>
                    <option value="narration">{t("home.aiModeNarration")}</option>
                    <option value="multi_role">{t("home.aiModeMultiRole")}</option>
                    <option value="custom">{t("home.aiModeCustom")}</option>
                  </select>
                </div>
                <div className="field mb-0">
                  <label>{t("home.deepseekModel")}</label>
                  <select
                    value={deepseekModel}
                    onChange={(e) => setDeepseekModel(e.target.value)}
                  >
                    <option value="deepseek-v4-flash">deepseek-v4-flash</option>
                    <option value="deepseek-v4-pro">deepseek-v4-pro</option>
                  </select>
                </div>
              </div>

              {aiMode === "custom" && (
                <div className="field mb-0">
                  <label>{t("home.customPrompt")}</label>
                  <textarea
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={runOptimize}
                  disabled={!text.trim() || !!loading}
                >
                  {loading === t("home.loadingOptimize") ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Wand2 className="h-4 w-4 text-[var(--cyan)]" />
                  )}
                  {t("home.aiOptimize")}
                </Button>
                <span className="text-xs text-[var(--text-muted)]">
                  {zh ? "优化结果将填入下方 TTS 文本区" : "Result populates the TTS editor below"}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                {t("home.optimizedTtsText")}
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                disabled={!ttsText}
                onClick={() => {
                  const blob = new Blob([ttsText], { type: "text/plain" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "optimized.txt";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                {t("home.downloadOptimizedText")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <EmotionToolbar onInsert={insertTag} fishModel={fishModel} />
              <div className="field mb-0">
                <textarea
                  ref={ttsTextareaRef}
                  className="textarea-lg font-mono text-[13px]"
                  value={optimizedText}
                  placeholder={
                    zh
                      ? "留空则直接合成上方原文；点击标签可在光标处插入（选中文字点 <whisper> 可直接包裹）。"
                      : "Leave blank to synthesize source text; click tags to insert at cursor."
                  }
                  onChange={(e) => setOptimizedText(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Collapsible Dev Inspectors */}
          {project && (
            <details className="card collapsible-panel">
              <summary className="collapsible-summary">
                <span className="collapsible-title">{t("home.aiProject")}</span>
                <span className="collapsible-hint">{t("common.expand")}</span>
              </summary>
              <div className="collapsible-body">
                <p className="status">{project.summary}</p>
                <pre className="mono">{JSON.stringify(project, null, 2)}</pre>
              </div>
            </details>
          )}

          <details className="card collapsible-panel">
            <summary className="collapsible-summary">
              <span className="collapsible-title flex items-center gap-2">
                <Code2 className="h-4 w-4 text-[var(--text-muted)]" />
                {t("home.requestPreview")}
              </span>
              <span className="collapsible-hint">{t("common.expand")}</span>
            </summary>
            <div className="collapsible-body space-y-3">
              <pre className="mono">{JSON.stringify(requestPreview, null, 2)}</pre>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const cmd = buildFishCurl(
                    ttsText,
                    fishParams,
                    voice.binding.type === "reference_id"
                      ? voice.binding.reference_id
                      : voice.binding.type === "persistent_clone"
                        ? voice.binding.model_id
                        : undefined,
                    fishModel
                  );
                  void navigator.clipboard.writeText(cmd);
                  toast.success(zh ? "已复制 cURL 命令" : "Copied cURL command");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                {t("common.copyCurl")}
              </Button>
            </div>
          </details>
        </div>

        {/* Right Column: Sticky Control Rack */}
        <div className="space-y-4 xl:sticky xl:top-6 xl:col-span-5">
          <Card className="border-indigo-500/25 bg-gradient-to-b from-[var(--bg-surface)] to-[var(--bg-elevated)]">
            <CardContent className="space-y-3 p-4">
              <Button
                size="lg"
                className="w-full text-sm font-semibold"
                onClick={runTTS}
                disabled={!ttsText.trim() || !!loading}
              >
                {loading === t("home.loadingGenerate") ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {loading === t("home.loadingGenerate")
                  ? t("home.loadingGenerate")
                  : t("home.previewGenerate")}
              </Button>

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {error}
                </div>
              )}

              {audioUrl && downloadId && (
                <div className="space-y-2 pt-1">
                  <AudioPlayer
                    src={audioUrl}
                    title={ttsText.slice(0, 40) || t("home.player")}
                    subtitle={`${fishModel} · ${(fishParams.format ?? "mp3").toUpperCase()}`}
                    downloadHref={activeDownloadHref}
                    audioKey={downloadId}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {t("pendingAudio.ephemeralHint")}
                    </span>
                    {activeDownloadHref && (
                      <TrackedDownloadLink
                        audioKey={downloadId}
                        className="btn secondary text-xs py-1 px-2.5 shrink-0"
                        href={activeDownloadHref}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {t("home.downloadAudio")}
                      </TrackedDownloadLink>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <FishModelSelect value={fishModel} onChange={setFishModel} />
            </CardContent>
          </Card>

          <VoiceBindingPanel
            apiMode="direct"
            binding={voice.binding}
            onChange={voice.setBinding}
            onMsgpackInput={voice.setMsgpackInput}
          />

          <FishParamsPanel params={fishParams} onChange={setFishParams} fishModel={fishModel} />
        </div>
      </div>
    </div>
  );
}
