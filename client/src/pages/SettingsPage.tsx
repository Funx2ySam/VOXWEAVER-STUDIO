import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { useSettingsStore } from "../stores/settings";

export function SettingsPage() {
  const { t } = useI18n();
  const settingsConfig = useSettingsStore((s) => s.settingsConfig);
  const health = useSettingsStore((s) => s.health);
  const loadSettingsConfig = useSettingsStore((s) => s.loadSettingsConfig);
  const runHealthCheck = useSettingsStore((s) => s.runHealthCheck);
  const [loadingConfig, setLoadingConfig] = useState(!settingsConfig);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const hasCache = !!useSettingsStore.getState().settingsConfig;
    setLoadingConfig(!hasCache);
    loadSettingsConfig()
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

  const config = settingsConfig;
  const fullJson = config ? { ...config, ...(health ? { health } : {}) } : null;

  return (
    <div>
      <h2>{t("settings.title")}</h2>
      {loadingConfig && !config && <p className="status">{t("settings.loading")}</p>}
      {config && (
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
          {fullJson && (
            <details className="collapsible-panel nested-details">
              <summary className="collapsible-summary">
                <span className="collapsible-title">{t("settings.rawJson")}</span>
                <span className="collapsible-hint">{t("common.expand")}</span>
              </summary>
              <div className="collapsible-body">
                <pre className="mono">{JSON.stringify(fullJson, null, 2)}</pre>
              </div>
            </details>
          )}
        </div>
      )}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}