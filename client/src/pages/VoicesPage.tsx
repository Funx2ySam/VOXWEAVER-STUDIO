import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api";

export function VoicesPage() {
  const [voices, setVoices] = useState<unknown>(null);
  const [title, setTitle] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadVoices = async (selfOnly = true) => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch(`/voices?self_only=${selfOnly}`);
      setVoices(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVoices();
  }, []);

  const createClone = async (files: FileList | null) => {
    if (!files?.length || !title) return;
    const form = new FormData();
    form.append("title", title);
    form.append("visibility", "private");
    Array.from(files).forEach((f) => form.append("voices[]", f));
    try {
      await apiFetch("/voices/create", { method: "POST", body: form });
      await loadVoices();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const previewVoice = async () => {
    if (!referenceId) return;
    try {
      const result = await apiFetch<{ download_id: string }>(`/voices/${referenceId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Hello from VoxWeaver Studio." }),
      });
      window.open(`/api/download/${result.download_id}`, "_blank");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      <h2>Voice Library & Cloning</h2>
      <div className="card">
        <div className="actions">
          <button type="button" className="btn secondary" onClick={() => loadVoices(true)}>
            My voices
          </button>
          <button type="button" className="btn secondary" onClick={() => loadVoices(false)}>
            Search all
          </button>
        </div>
        <div className="field">
          <label>reference_id lookup / preview</label>
          <input value={referenceId} onChange={(e) => setReferenceId(e.target.value)} />
        </div>
        <button type="button" className="btn" onClick={previewVoice}>
          Preview voice
        </button>
      </div>

      <div className="card">
        <h3>Create persistent clone</h3>
        <div className="field">
          <label>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>Sample audio files</label>
          <input type="file" accept="audio/*" multiple onChange={(e) => createClone(e.target.files)} />
        </div>
        <p className="status">Uses Fish POST /model with train_mode: fast. Only trained models can be used in batch.</p>
      </div>

      <div className="card">
        <h3>Voices</h3>
        <pre className="mono">{JSON.stringify(voices, null, 2)}</pre>
      </div>

      {loading && <p className="status">Loading...</p>}
      {error && <p className="status error">{error}</p>}
    </div>
  );
}