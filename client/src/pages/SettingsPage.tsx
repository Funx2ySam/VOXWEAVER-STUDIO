import { useEffect, useState } from "react";
import type { DeepseekModePromptKey, DeepseekPromptSettings } from "@voxweaver/shared";
import { DEFAULT_DEEPSEEK_PROMPTS } from "@voxweaver/shared";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Cpu,
  DownloadCloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui";
import { useI18n } from "../i18n";
import { useSettingsStore } from "../stores/settings";

const MODE_KEYS: DeepseekModePromptKey[] = ["light", "expressive", "narration", "multi_role"];

const MODE_LABEL_KEYS: Record<
  DeepseekModePromptKey,
  "settings.modeLight" | "settings.modeExpressive" | "settings.modeNarration" | "settings.modeMultiRole"
> = {
  light: "settings.modeLight",
  expressive: "settings.modeExpressive",
  narration: "settings.modeNarration",
  multi_role: "settings.modeMultiRole",
};

const AI_PRESETS = [
  {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    models: "gpt-4o-mini, gpt-4o",
  },
  {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    models: "deepseek-chat, deepseek-reasoner",
  },
  {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    models: "openai/gpt-4o-mini, anthropic/claude-3.5-sonnet",
  },
  {
    label: "SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V3",
    models: "deepseek-ai/DeepSeek-V3, Qwen/Qwen2.5-72B-Instruct",
  },
  {
    label: "Ollama (Local)",
    baseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5:14b",
    models: "qwen2.5:14b, llama3.3",
  },
];

export function SettingsPage() {
  const { t, locale } = useI18n();
  const settingsConfig = useSettingsStore((s) => s.settingsConfig);
  const health = useSettingsStore((s) => s.health);
  const loadSettingsConfig = useSettingsStore((s) => s.loadSettingsConfig);
  const runHealthCheck = useSettingsStore((s) => s.runHealthCheck);
  const saveAiConfig = useSettingsStore((s) => s.saveAiConfig);
  const resetAiConfig = useSettingsStore((s) => s.resetAiConfig);
  const fetchAiModels = useSettingsStore((s) => s.fetchAiModels);
  const saveDeepseekPrompts = useSettingsStore((s) => s.saveDeepseekPrompts);
  const resetDeepseekPrompts = useSettingsStore((s) => s.resetDeepseekPrompts);

  const [loadingConfig, setLoadingConfig] = useState(!settingsConfig);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [resettingAi, setResettingAi] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [savingPrompts, setSavingPrompts] = useState(false);
  const [resettingPrompts, setResettingPrompts] = useState(false);
  const [error, setError] = useState("");
  const [prompts, setPrompts] = useState<DeepseekPromptSettings>(DEFAULT_DEEPSEEK_PROMPTS);

  // OpenAI-compatible AI config form state
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiApiKey, setAiApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiDefaultModel, setAiDefaultModel] = useState("");
  const [aiModelsText, setAiModelsText] = useState("");

  const syncAiForm = (cfg?: typeof settingsConfig) => {
    const ai = cfg?.ai_config;
    if (ai) {
      setAiBaseUrl(ai.base_url);
      setAiDefaultModel(ai.default_model);
      setAiModelsText(ai.models.join(", "));
      setAiApiKey("");
    } else if (cfg) {
      setAiDefaultModel(cfg.ai_default_model ?? cfg.deepseek_default_model ?? "");
      setAiModelsText((cfg.ai_models ?? cfg.deepseek_models ?? []).join(", "));
    }
  };

  useEffect(() => {
    let cancelled = false;
    const hasCache = !!useSettingsStore.getState().settingsConfig;
    setLoadingConfig(!hasCache);
    loadSettingsConfig()
      .then((data) => {
        if (!cancelled) {
          if (data.ai_prompts ?? data.deepseek_prompts) {
            setPrompts((data.ai_prompts ?? data.deepseek_prompts)!);
          }
          syncAiForm(data);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadSettingsConfig]);

  useEffect(() => {
    if (settingsConfig?.ai_prompts ?? settingsConfig?.deepseek_prompts) {
      setPrompts((settingsConfig.ai_prompts ?? settingsConfig.deepseek_prompts)!);
    }
    if (settingsConfig?.ai_config) {
      syncAiForm(settingsConfig);
    }
  }, [settingsConfig?.ai_prompts, settingsConfig?.deepseek_prompts, settingsConfig?.ai_config]);

  const refreshHealth = async () => {
    setRefreshing(true);
    setError("");
    try {
      await runHealthCheck();
      toast.success(t("settings.refreshHealth"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveAiConfig = async () => {
    setSavingAi(true);
    setError("");
    try {
      const models = aiModelsText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await saveAiConfig({
        base_url: aiBaseUrl.trim() || undefined,
        ...(aiApiKey.trim() ? { api_key: aiApiKey.trim() } : {}),
        default_model: aiDefaultModel.trim() || undefined,
        models: models.length ? models : undefined,
      });
      setAiBaseUrl(saved.base_url);
      setAiDefaultModel(saved.default_model);
      setAiModelsText(saved.models.join(", "));
      setAiApiKey("");
      toast.success(t("settings.aiConfigSaved"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingAi(false);
    }
  };

  const handleResetAiConfig = async () => {
    setResettingAi(true);
    setError("");
    try {
      const restored = await resetAiConfig();
      setAiBaseUrl(restored.base_url);
      setAiDefaultModel(restored.default_model);
      setAiModelsText(restored.models.join(", "));
      setAiApiKey("");
      toast.success(t("settings.aiConfigReset"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setResettingAi(false);
    }
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setError("");
    try {
      const models = await fetchAiModels({
        base_url: aiBaseUrl.trim() || undefined,
        ...(aiApiKey.trim() ? { api_key: aiApiKey.trim() } : {}),
      });
      if (!models.length) {
        toast.info("No models returned from /models");
        return;
      }
      setAiModelsText(models.join(", "));
      if (!aiDefaultModel.trim() || !models.includes(aiDefaultModel.trim())) {
        setAiDefaultModel(models[0]);
      }
      toast.success(`Fetched ${models.length} models`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setFetchingModels(false);
    }
  };

  const savePrompts = async () => {
    setSavingPrompts(true);
    setError("");
    try {
      await saveDeepseekPrompts(prompts);
      toast.success(t("settings.promptsSaved"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingPrompts(false);
    }
  };

  const resetPrompts = async () => {
    setResettingPrompts(true);
    setError("");
    try {
      const restored = await resetDeepseekPrompts();
      setPrompts(restored);
      toast.success(t("settings.promptsReset"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setResettingPrompts(false);
    }
  };

  const config = settingsConfig;
  const fullJson = config ? { ...config, ...(health ? { health } : {}) } : null;
  const aiHealth = health?.ai ?? health?.deepseek;

  const healthItems = health
    ? [
        { key: "fish", label: t("settings.fish"), ...health.fish },
        {
          key: "ai",
          label: t("settings.deepseek"),
          ok: aiHealth?.ok ?? false,
          message: aiHealth?.message ?? "",
        },
        { key: "ffmpeg", label: t("settings.ffmpeg"), ...health.ffmpeg },
      ]
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--foreground)]">
            <Settings className="h-5 w-5 text-[var(--primary)]" />
            {t("settings.title")}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t("settings.manualHint")}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={refreshHealth}
          disabled={refreshing}
          className="gap-1.5"
        >
          {refreshing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {refreshing ? t("settings.refreshing") : t("settings.refreshHealth")}
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {error}
        </div>
      )}

      {loadingConfig && !config && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--muted-foreground)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("settings.loading")}
        </div>
      )}

      {config && (
        <>
          {/* Runtime & Health Status */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Activity className="h-4 w-4 text-[var(--primary)]" />
                  Runtime & Health
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {t("settings.fishModel")} {config.fish_model}
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {t("settings.deepseekDefault")}{" "}
                    {config.ai_config?.default_model ??
                      config.ai_default_model ??
                      config.deepseek_default_model}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {healthItems ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {healthItems.map((item) => (
                    <div
                      key={item.key}
                      className={`rounded-xl border p-3.5 ${
                        item.ok
                          ? "border-emerald-500/25 bg-emerald-500/5"
                          : "border-red-500/25 bg-red-500/5"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          {item.label}
                        </span>
                        {item.ok ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-400" />
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--muted-foreground)]">
                        {item.message}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--muted-foreground)]">
                  {t("settings.healthPending")}
                </p>
              )}
            </CardContent>
          </Card>

          {/* OpenAI-Compatible AI Provider Configuration */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <KeyRound className="h-4 w-4 text-[var(--primary)]" />
                      {t("settings.aiConfigTitle")}
                    </CardTitle>
                    {config.ai_config && (
                      <Badge
                        variant={config.ai_config.source === "saved" ? "info" : "secondary"}
                        className="text-[10px]"
                      >
                        {config.ai_config.source === "saved"
                          ? t("settings.aiSourceSaved")
                          : t("settings.aiSourceEnv")}
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="mt-1 text-xs">
                    {t("settings.aiConfigHint")}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleResetAiConfig}
                    disabled={resettingAi}
                    className="gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("settings.aiResetConfig")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveAiConfig}
                    disabled={savingAi}
                    className="gap-1.5"
                  >
                    {savingAi ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {savingAi ? t("settings.aiSavingConfig") : t("settings.aiSaveConfig")}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Quick Provider Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {AI_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setAiBaseUrl(preset.baseUrl);
                      setAiDefaultModel(preset.defaultModel);
                      setAiModelsText(preset.models);
                    }}
                    className="rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:border-[var(--primary)]/60 hover:text-[var(--foreground)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--foreground)]">
                    {t("settings.aiBaseUrl")}
                  </label>
                  <input
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--foreground)]">
                      {t("settings.aiApiKey")}
                    </label>
                    {config.ai_config?.has_api_key && (
                      <span className="font-mono text-[10px] text-emerald-400">
                        {config.ai_config.api_key_masked}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showApiKey ? "text" : "password"}
                      value={aiApiKey}
                      onChange={(e) => setAiApiKey(e.target.value)}
                      placeholder={
                        config.ai_config?.has_api_key
                          ? config.ai_config.api_key_masked
                          : "sk-..."
                      }
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pl-3 pr-9 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    >
                      {showApiKey ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {t("settings.aiApiKeyKeepHint")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--foreground)]">
                    {t("settings.aiDefaultModel")}
                  </label>
                  <input
                    value={aiDefaultModel}
                    onChange={(e) => setAiDefaultModel(e.target.value)}
                    placeholder="gpt-4o-mini"
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--foreground)]">
                      {t("settings.aiModelsList")}
                    </label>
                    <button
                      type="button"
                      disabled={fetchingModels}
                      onClick={handleFetchModels}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
                    >
                      {fetchingModels ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <DownloadCloud className="h-3 w-3" />
                      )}
                      {fetchingModels
                        ? t("settings.aiFetchingModels")
                        : t("settings.aiFetchModels")}
                    </button>
                  </div>
                  <input
                    value={aiModelsText}
                    onChange={(e) => setAiModelsText(e.target.value)}
                    placeholder="gpt-4o-mini, gpt-4o"
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Enabled Fish Models */}
          {config.fish_model_specs?.length ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Cpu className="h-4 w-4 text-[var(--primary)]" />
                  {t("settings.fishEnabledModels")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {config.fish_model_specs.map((spec) => (
                    <div
                      key={spec.id}
                      className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--background)]/50 p-3.5 space-y-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-[var(--foreground)]">
                              {spec.label}
                            </div>
                            <div className="font-mono text-[11px] text-[var(--muted-foreground)]">
                              {spec.id}
                            </div>
                          </div>
                          <Badge
                            variant={
                              spec.tier === "free"
                                ? "success"
                                : spec.tier === "paid"
                                  ? "info"
                                  : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {spec.tier === "free"
                              ? t("fish.tierFree")
                              : spec.tier === "paid"
                                ? t("fish.tierPaid")
                                : t("fish.tierLegacy")}
                          </Badge>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                          {locale === "zh" ? spec.description_zh : spec.description_en}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {spec.supportsScopedTags && (
                          <Badge variant="outline" className="text-[10px]">
                            {t("settings.fishScopedTags")}
                          </Badge>
                        )}
                        {spec.supportsNativeMultiSpeaker && (
                          <Badge variant="outline" className="text-[10px]">
                            {t("settings.fishNativeSpeakers", { max: spec.maxNativeSpeakers })}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* AI Prompts */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                    {t("settings.promptsTitle")}
                  </CardTitle>
                  <CardDescription className="mt-1 text-xs">
                    {t("settings.promptsHint")}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={resetPrompts}
                    disabled={resettingPrompts}
                    className="gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {resettingPrompts ? t("settings.resettingPrompts") : t("settings.resetPrompts")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={savePrompts}
                    disabled={savingPrompts}
                    className="gap-1.5"
                  >
                    {savingPrompts ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {savingPrompts ? t("settings.savingPrompts") : t("settings.savePrompts")}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">
                  {t("settings.systemPrompt")}
                </label>
                <textarea
                  rows={6}
                  value={prompts.system_prompt}
                  onChange={(e) =>
                    setPrompts((prev) => ({ ...prev, system_prompt: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--foreground)]">
                  {t("settings.reviewPrompt")}
                </label>
                <textarea
                  rows={4}
                  value={prompts.review_extra_rules}
                  onChange={(e) =>
                    setPrompts((prev) => ({ ...prev, review_extra_rules: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {MODE_KEYS.map((mode) => (
                  <div key={mode} className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--foreground)]">
                      {t(MODE_LABEL_KEYS[mode])}
                    </label>
                    <textarea
                      rows={4}
                      value={prompts.mode_prompts[mode]}
                      onChange={(e) =>
                        setPrompts((prev) => ({
                          ...prev,
                          mode_prompts: { ...prev.mode_prompts, [mode]: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Raw JSON Inspector */}
          {fullJson && (
            <details className="group rounded-xl border border-[var(--border)] bg-[var(--card)]">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                <span>{t("settings.rawJson")}</span>
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-[var(--border)] p-4">
                <pre className="max-h-96 overflow-auto font-mono text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                  {JSON.stringify(fullJson, null, 2)}
                </pre>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
