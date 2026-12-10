import { useEffect, useState } from "react";
import type { DeepseekModePromptKey, DeepseekPromptSettings } from "@voxweaver/shared";
import { DEFAULT_DEEPSEEK_PROMPTS } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { useSettingsStore } from "../stores/settings";

const MODE_KEYS: DeepseekModePromptKey[] = ["light", "expressive", "narration", "multi_role"];

const MODE_LABEL_KEYS: Record<DeepseekModePromptKey, "settings.modeLight" | "settings.modeExpressive" | "settings.modeNarration" | "settings.modeMultiRole"> = {
  light: "settings.modeLight",
  expressive: "settings.modeExpressive",
  narration: "settings.modeNarration",
  multi_role: "settings.modeMultiRole",
};

export function SettingsPage() {
  const { t, locale } = useI18n();
  const settingsConfig = useSettingsStore((s) => s.settingsConfig);
  const health = useSettingsStore((s) => s.health);
  const loadSettingsConfig = useSettingsStore((s) => s.loadSettingsConfig);
  const runHealthCheck = useSettingsStore((s) => s.runHealthCheck);
  const saveDeepseekPrompts = useSettingsStore((s) => s.saveDeepseekPrompts);
  const resetDeepseekPrompts = useSettingsStore((s) => s.resetDeepseekPrompts);
  const [loadingConfig, setLoadingConfig] = useState(!settingsConfig);
  const [refreshing, setRefreshing] = useState(false);
  const [savingPrompts, setSavingPrompts] = useState(false);
  const [resettingPrompts, setResettingPrompts] = useState(false);
  const [error, setError] = useState("");
  const [promptMessage, setPromptMessage] = useState("");
  const [prompts, setPrompts] = useState<DeepseekPromptSettings>(DEFAULT_DEEPSEEK_PROMPTS);

  useEffect(() => {
    let cancelled = false;
    const hasCache = !!useSettingsStore.getState().settingsConfig;
    setLoadingConfig(!hasCache);
    loadSettingsConfig()
      .then((data) => {
        if (!cancelled && data.deepseek_prompts) setPrompts(data.deepseek_prompts);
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
    if (settingsConfig?.deepseek_prompts) {
      setPrompts(settingsConfig.deepseek_prompts);
    }
  }, [settingsConfig?.deepseek_prompts]);

  const refreshHealth = async () => {
    setRefreshing(true);
    setError("");
    try {
      await runHealthCheck();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRefreshing(false);
    }
  };

  const savePrompts = async () => {
    setSavingPrompts(true);
    setError("");
    setPromptMessage("");
    try {
      await saveDeepseekPrompts(prompts);
      setPromptMessage(t("settings.promptsSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingPrompts(false);
    }
  };

  const resetPrompts = async () => {
    setResettingPrompts(true);
    setError("");
    setPromptMessage("");
    try {
      const restored = await resetDeepseekPrompts();
      setPrompts(restored);
      setPromptMessage(t("settings.promptsReset"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setResettingPrompts(false);
    }
  };

  const config = settingsConfig;
  const fullJson = config ? { ...config, ...(health ? { health } : {}) } : null;

  return (
    <div>
      <h2>{t("settings.title")}</h2>
      {loadingConfig && !config && <p className="status">{t("settings.loading")}</p>}
      {config && (
        <>
          <div className="card">
            <p>
              {t("settings.fishModel")} <strong>{config.fish_model}</strong>
            </p>
            <p>
              {t("settings.deepseekDefault")} <strong>{config.deepseek_default_model}</strong>
            </p>

            {health ? (
              <ul>
                <li className={health.fish.ok ? "status success" : "status error"}>
                  {t("settings.fish")}: {health.fish.message}
                </li>
                <li className={health.deepseek.ok ? "status success" : "status error"}>
                  {t("settings.deepseek")}: {health.deepseek.message}
                </li>
                <li className={health.ffmpeg.ok ? "status success" : "status error"}>
                  {t("settings.ffmpeg")}: {health.ffmpeg.message}
                </li>
              </ul>
            ) : (
              <p className="status muted">{t("settings.healthPending")}</p>
            )}

            <div className="actions">
              <button
                type="button"
                className="btn secondary"
                onClick={refreshHealth}
                disabled={refreshing}
              >
                {refreshing ? t("settings.refreshing") : t("settings.refreshHealth")}
              </button>
            </div>
            <p className="status muted small">{t("settings.manualHint")}</p>
          </div>

          {config.fish_model_specs?.length ? (
            <div className="card">
              <h3>{t("settings.fishEnabledModels")}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("fish.modelLabel")}</th>
                    <th>{t("common.type")}</th>
                    <th>{t("settings.fishCapabilities")}</th>
                    <th>{t("common.description")}</th>
                  </tr>
                </thead>
                <tbody>
                  {config.fish_model_specs.map((spec) => (
                    <tr key={spec.id}>
                      <td>
                        <strong>{spec.label}</strong>
                        <div className="mono small muted">{spec.id}</div>
                      </td>
                      <td>
                        {spec.tier === "free"
                          ? t("fish.tierFree")
                          : spec.tier === "paid"
                            ? t("fish.tierPaid")
                            : t("fish.tierLegacy")}
                      </td>
                      <td className="small">
                        {spec.supportsScopedTags && <div>{t("settings.fishScopedTags")}</div>}
                        {spec.supportsNativeMultiSpeaker && (
                          <div>{t("settings.fishNativeSpeakers", { max: spec.maxNativeSpeakers })}</div>
                        )}
                      </td>
                      <td className="small">
                        {locale === "zh" ? spec.description_zh : spec.description_en}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className="card">
            <h3>{t("settings.promptsTitle")}</h3>
            <p className="status muted small">{t("settings.promptsHint")}</p>

            <div className="field">
              <label>{t("settings.systemPrompt")}</label>
              <textarea
                className="textarea-prompt"
                value={prompts.system_prompt}
                onChange={(e) => setPrompts((prev) => ({ ...prev, system_prompt: e.target.value }))}
              />
            </div>

            <div className="field">
              <label>{t("settings.reviewPrompt")}</label>
              <textarea
                className="textarea-prompt compact"
                value={prompts.review_extra_rules}
                onChange={(e) =>
                  setPrompts((prev) => ({ ...prev, review_extra_rules: e.target.value }))
                }
              />
            </div>

            {MODE_KEYS.map((mode) => (
              <div className="field" key={mode}>
                <label>{t(MODE_LABEL_KEYS[mode])}</label>
                <textarea
                  className="textarea-prompt compact"
                  value={prompts.mode_prompts[mode]}
                  onChange={(e) =>
                    setPrompts((prev) => ({
                      ...prev,
                      mode_prompts: { ...prev.mode_prompts, [mode]: e.target.value },
                    }))
                  }
                />
              </div>
            ))}

            <div className="actions">
              <button type="button" className="btn" onClick={savePrompts} disabled={savingPrompts}>
                {savingPrompts ? t("settings.savingPrompts") : t("settings.savePrompts")}
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={resetPrompts}
                disabled={resettingPrompts}
              >
                {resettingPrompts ? t("settings.resettingPrompts") : t("settings.resetPrompts")}
              </button>
            </div>
            {promptMessage && <p className="status success">{promptMessage}</p>}
          </div>

          {fullJson && (
            <details className="card collapsible-panel">
              <summary className="collapsible-summary">
                <span className="collapsible-title">{t("settings.rawJson")}</span>
                <span className="collapsible-hint">{t("common.expand")}</span>
              </summary>
              <div className="collapsible-body">
                <pre className="mono">{JSON.stringify(fullJson, null, 2)}</pre>
              </div>
            </details>
          )}
        </>
      )}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}