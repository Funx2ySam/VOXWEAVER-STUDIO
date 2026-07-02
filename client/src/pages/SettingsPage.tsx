import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api";

type SettingsResponse = {
  fish_model: string;
  deepseek_default_model: string;
  health: {
    fish: { ok: boolean; message: string };
    deepseek: { ok: boolean; message: string };
    ffmpeg: { ok: boolean; message: string };
  };
};

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<SettingsResponse>("/settings")
      .then(setSettings)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div>
      <h2>Settings & Health</h2>
      {settings && (
        <div className="card">
          <p>
            Fish model: <strong>{settings.fish_model}</strong>
          </p>
          <p>
            DeepSeek default: <strong>{settings.deepseek_default_model}</strong>
          </p>
          <ul>
            <li className={settings.health.fish.ok ? "status success" : "status error"}>
              Fish: {settings.health.fish.message}
            </li>
            <li className={settings.health.deepseek.ok ? "status success" : "status error"}>
              DeepSeek: {settings.health.deepseek.message}
            </li>
            <li className={settings.health.ffmpeg.ok ? "status success" : "status error"}>
              ffmpeg: {settings.health.ffmpeg.message}
            </li>
          </ul>
          <pre className="mono">{JSON.stringify(settings, null, 2)}</pre>
        </div>
      )}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}