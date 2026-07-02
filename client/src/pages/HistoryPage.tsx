import { useEffect, useState } from "react";
import type { HistoryItem } from "@voxweaver/shared";
import { apiFetch } from "../utils/api";

export function HistoryPage() {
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
      <h2>History</h2>
      {items.map((item) => (
        <div key={item.id} className="card">
          <h3>{item.title}</h3>
          <p className="status">
            {item.mode} · {new Date(item.created_at).toLocaleString()}
          </p>
          <pre className="mono">{JSON.stringify(item, null, 2)}</pre>
          <button type="button" className="btn danger" onClick={() => remove(item.id)}>
            Delete
          </button>
        </div>
      ))}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}