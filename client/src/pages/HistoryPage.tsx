import { useEffect, useState } from "react";
import type { HistoryItem } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { apiFetch } from "../utils/api";

export function HistoryPage() {
  const { t } = useI18n();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const data = await apiFetch<{ items: HistoryItem[] }>("/history");
      setItems(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (id: string) => {
    await apiFetch(`/history/${id}`, { method: "DELETE" });
    await load();
  };

  return (
    <div>
      <h2>{t("history.title")}</h2>
      <p className="status">{t("history.retention")}</p>
      {items.map((item) => (
        <div key={item.id} className="card">
          <h3>{item.title}</h3>
          <p className="status">
            {item.mode} · {new Date(item.created_at).toLocaleString()}
          </p>
          <details className="collapsible-panel nested-details">
            <summary className="collapsible-summary">
              <span className="collapsible-title">{t("history.details")}</span>
              <span className="collapsible-hint">{t("common.expand")}</span>
            </summary>
            <div className="collapsible-body">
              <pre className="mono">{JSON.stringify(item, null, 2)}</pre>
            </div>
          </details>
          <div className="actions">
            <button type="button" className="btn danger" onClick={() => remove(item.id)}>
              {t("history.delete")}
            </button>
          </div>
        </div>
      ))}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}