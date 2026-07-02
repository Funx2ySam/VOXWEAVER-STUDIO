import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../utils/api";

type FishVoice = {
  _id?: string;
  title?: string;
  state?: string;
  description?: string;
  visibility?: string;
};

type VoicesList = {
  items?: FishVoice[];
  total?: number;
};

export function VoicesPage() {
  const [voices, setVoices] = useState<VoicesList | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [transcripts, setTranscripts] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [referenceId, setReferenceId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [pollStatus, setPollStatus] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loadVoices = async (selfOnly = true) => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<VoicesList>(`/voices?self_only=${selfOnly}`);
      setVoices(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVoices();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const startPolling = (modelId: string) => {
    setPollingId(modelId);
    setPollStatus("polling");
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const voice = await apiFetch<FishVoice>(`/voices/${modelId}`);
        setPollStatus(voice.state ?? "unknown");
        if (voice.state === "trained" || voice.state === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          setPollingId(null);
          await loadVoices();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 3000);
  };

  const createClone = async () => {
    if (!pendingFiles.length || !title) return;
    const form = new FormData();
    form.append("title", title);
    form.append("description", description);
    form.append("visibility", "private");
    pendingFiles.forEach((f) => form.append("voices[]", f));
    transcripts.forEach((t, i) => form.append("texts", t || `Reference transcript for sample ${i + 1}`));
    try {
      const result = await apiFetch<FishVoice>("/voices/create", { method: "POST", body: form });
      setPendingFiles([]);
      setTranscripts([]);
      if (result._id) {
        setReferenceId(result._id);
        startPolling(result._id);
      }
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

  const updateVoice = async () => {
    if (!referenceId) return;
    try {
      await apiFetch(`/voices/${referenceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, description: editDescription }),
      });
      await loadVoices();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const deleteVoice = async () => {
    if (!referenceId) return;
    try {
      await apiFetch(`/voices/${referenceId}`, { method: "DELETE" });
      setReferenceId("");
      await loadVoices();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onFilesSelected = (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    setPendingFiles(list);
    setTranscripts(list.map((_, i) => transcripts[i] ?? ""));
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
          <label>reference_id</label>
          <input value={referenceId} onChange={(e) => setReferenceId(e.target.value)} />
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={previewVoice}>
            Preview voice
          </button>
          <button type="button" className="btn secondary" onClick={() => referenceId && startPolling(referenceId)}>
            Check training status
          </button>
        </div>
        {pollingId && <p className="status">Polling {pollingId}: {pollStatus}</p>}
      </div>

      <div className="card">
        <h3>Update / delete voice</h3>
        <div className="field">
          <label>Title</label>
          <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>Description</label>
          <input value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
        </div>
        <div className="actions">
          <button type="button" className="btn secondary" onClick={updateVoice}>
            Update metadata
          </button>
          <button type="button" className="btn danger" onClick={deleteVoice}>
            Delete voice
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Create persistent clone</h3>
        <div className="field">
          <label>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label>Sample audio files</label>
          <input type="file" accept="audio/*" multiple onChange={(e) => onFilesSelected(e.target.files)} />
        </div>
        {pendingFiles.map((file, idx) => (
          <div key={file.name} className="field">
            <label>Transcript — {file.name}</label>
            <input
              value={transcripts[idx] ?? ""}
              onChange={(e) => {
                const next = [...transcripts];
                next[idx] = e.target.value;
                setTranscripts(next);
              }}
            />
          </div>
        ))}
        <button type="button" className="btn" onClick={createClone} disabled={!title || !pendingFiles.length}>
          Create clone (train_mode: fast)
        </button>
        <p className="status">Only voices with state=trained can be used for batch generation.</p>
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