import { useEffect, useRef, useState } from "react";
import type { VoiceRegistryEntry } from "@voxweaver/shared";
import { formatRoleStylePrefix } from "@voxweaver/shared";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, audioDownloadUrl, downloadUrl } from "../utils/api";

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
  const { t } = useI18n();
  const [registry, setRegistry] = useState<VoiceRegistryEntry[]>([]);
  const [myVoices, setMyVoices] = useState<VoicesList | null>(null);
  const [marketVoices, setMarketVoices] = useState<VoicesList | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [transcripts, setTranscripts] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [referenceId, setReferenceId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [pollStatus, setPollStatus] = useState("");
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [previewDownloadIds, setPreviewDownloadIds] = useState<Record<string, string>>({});
  const [previewLoading, setPreviewLoading] = useState<Record<string, boolean>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [error, setError] = useState("");
  const [registryLoading, setRegistryLoading] = useState(true);
  const [myVoicesLoading, setMyVoicesLoading] = useState(true);
  const [marketLoading, setMarketLoading] = useState(true);
  const [syncingStates, setSyncingStates] = useState(false);

  const loadRegistry = async (enrich = false) => {
    if (!enrich) setRegistryLoading(true);
    else setSyncingStates(true);
    try {
      const data = await apiFetch<{ items: VoiceRegistryEntry[] }>(
        `/voices/registry${enrich ? "?enrich=true" : ""}`
      );
      setRegistry(data.items);
    } catch (e) {
      if (!enrich) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (!enrich) setRegistryLoading(false);
      else setSyncingStates(false);
    }
  };

  const loadMyVoices = async () => {
    setMyVoicesLoading(true);
    try {
      const mine = await apiFetch<VoicesList>("/voices?self_only=true");
      setMyVoices(mine);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMyVoicesLoading(false);
    }
  };

  const loadMarketVoices = async () => {
    setMarketLoading(true);
    try {
      const market = await apiFetch<VoicesList>("/voices?self_only=false&page_size=20");
      setMarketVoices(market);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setMarketLoading(false);
    }
  };

  const loadVoices = async () => {
    setError("");
    await Promise.all([loadRegistry(false), loadMyVoices(), loadMarketVoices()]);
    void loadRegistry(true);
  };

  useEffect(() => {
    void loadVoices();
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
        setPollStatus(voice.state ?? t("common.unknown"));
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
    transcripts.forEach((line, i) =>
      form.append("texts", line || t("voices.referenceTranscript", { n: i + 1 }))
    );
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

  const previewRegistryVoice = async (entry: VoiceRegistryEntry) => {
    if (!entry.model_id) return;
    setPreviewLoading((prev) => ({ ...prev, [entry.id]: true }));
    setError("");
    try {
      const result = await apiFetch<{ download_id: string }>(`/voices/${entry.model_id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: entry.sample_text ?? t("voices.defaultPreviewText"),
          voice_style: entry.voice_style,
          fish_model: useSettingsStore.getState().fishModel,
        }),
      });
      setPreviewUrls((prev) => ({ ...prev, [entry.id]: downloadUrl(result.download_id) }));
      setPreviewDownloadIds((prev) => ({ ...prev, [entry.id]: result.download_id }));
      const store = usePendingAudioStore.getState();
      const previousId = previewDownloadIds[entry.id];
      if (previousId) store.unregister(previousId);
      store.register(
        result.download_id,
        entry.sample_text ?? entry.role_name ?? t("voices.previewFallback"),
        "voices",
        { reset: true }
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPreviewLoading((prev) => ({ ...prev, [entry.id]: false }));
    }
  };

  const previewVoice = async () => {
    if (!referenceId) return;
    const previewText = t("voices.selectedPreviewText");
    try {
      const result = await apiFetch<{ download_id: string }>(`/voices/${referenceId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: previewText,
          fish_model: useSettingsStore.getState().fishModel,
        }),
      });
      setPreviewUrls((prev) => ({ ...prev, selected: downloadUrl(result.download_id) }));
      setPreviewDownloadIds((prev) => ({ ...prev, selected: result.download_id }));
      const store = usePendingAudioStore.getState();
      const previousId = previewDownloadIds.selected;
      if (previousId) store.unregister(previousId);
      store.register(result.download_id, previewText, "voices", { reset: true });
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

  const removeRegistryEntry = async (entryId: string) => {
    const previous = registry;
    setRegistry((items) => items.filter((item) => item.id !== entryId));
    setError("");
    try {
      const result = await apiFetch<{ ok: boolean }>(`/voices/registry/${entryId}`, {
        method: "DELETE",
      });
      if (!result.ok) throw new Error(t("voices.removeFailed"));
    } catch (e) {
      setRegistry(previous);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onFilesSelected = (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    setPendingFiles(list);
    setTranscripts(list.map((_, i) => transcripts[i] ?? ""));
  };

  const renderVoiceTable = (items: FishVoice[] | undefined, emptyLabel: string) => {
    if (!items?.length) return <p className="status">{emptyLabel}</p>;
    return (
      <table className="table">
        <thead>
          <tr>
            <th>{t("common.title")}</th>
            <th>{t("common.referenceId")}</th>
            <th>{t("common.state")}</th>
            <th>{t("common.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((voice) => (
            <tr key={voice._id}>
              <td>{voice.title ?? t("common.untitled")}</td>
              <td className="mono small">{voice._id}</td>
              <td>{voice.state ?? t("common.unknown")}</td>
              <td>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    if (!voice._id) return;
                    setReferenceId(voice._id);
                    setEditTitle(voice.title ?? "");
                    setEditDescription(voice.description ?? "");
                  }}
                >
                  {t("common.use")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div>
      <h2>{t("voices.title")}</h2>
      <div className="card">
        <p className="status">{t("voices.registryHint")}</p>
      </div>

      <div className="card">
        <h3>
          {t("voices.registryTitle")}
          {syncingStates && <span className="inline-status muted"> · {t("voices.syncingStates")}</span>}
        </h3>
        {registryLoading ? (
          <p className="status">{t("voices.loadingRegistry")}</p>
        ) : !registry.length ? (
          <p className="status">{t("voices.registryEmpty")}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("common.role")}</th>
                <th>{t("common.style")}</th>
                <th>{t("common.referenceId")}</th>
                <th>{t("common.state")}</th>
                <th>{t("common.preview")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {registry.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <strong>{entry.role_name ?? entry.title}</strong>
                    {entry.role_id && <div className="mono small muted">{entry.role_id}</div>}
                  </td>
                  <td>
                    {entry.voice_style ? (
                      <span className="mono small">{formatRoleStylePrefix(entry.voice_style)}</span>
                    ) : (
                      <span className="muted small">—</span>
                    )}
                    {entry.sample_text && <div className="small muted">{entry.sample_text}</div>}
                  </td>
                  <td className="mono small">{entry.model_id}</td>
                  <td>{entry.state ?? t("common.unknown")}</td>
                  <td>
                    <div className="voice-preview-cell">
                      <button
                        type="button"
                        className="btn secondary"
                        disabled={!!previewLoading[entry.id] || entry.state !== "trained"}
                        onClick={() => previewRegistryVoice(entry)}
                      >
                        {previewLoading[entry.id] ? t("voices.generating") : t("voices.previewClone")}
                      </button>
                      {entry.audition_download_id && (
                        <>
                          <audio
                            controls
                            className="role-voice-player"
                            src={downloadUrl(entry.audition_download_id)}
                          />
                          <TrackedDownloadLink
                            audioKey={entry.audition_download_id}
                            className="btn linkish"
                            href={audioDownloadUrl(
                              entry.audition_download_id,
                              entry.sample_text ?? entry.role_name ?? t("voices.auditionFallback")
                            )}
                          >
                            {t("voices.downloadLockedAudition")}
                          </TrackedDownloadLink>
                        </>
                      )}
                      {previewUrls[entry.id] && (
                        <>
                          <audio controls className="role-voice-player" src={previewUrls[entry.id]} />
                          {previewDownloadIds[entry.id] && (
                            <TrackedDownloadLink
                              audioKey={previewDownloadIds[entry.id]}
                              className="btn linkish"
                              href={audioDownloadUrl(
                                previewDownloadIds[entry.id],
                                entry.sample_text ?? entry.role_name ?? t("voices.previewFallback")
                              )}
                            >
                              {t("voices.downloadClonePreview")}
                            </TrackedDownloadLink>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="actions compact">
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => {
                          setReferenceId(entry.model_id);
                          setEditTitle(entry.title);
                        }}
                      >
                        {t("common.use")}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => entry.state !== "trained" && startPolling(entry.model_id)}
                      >
                        {t("voices.refreshState")}
                      </button>
                      <button type="button" className="btn danger" onClick={() => removeRegistryEntry(entry.id)}>
                        {t("voices.removeRecord")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>{t("voices.myClones")}</h3>
        {myVoicesLoading ? (
          <p className="status">{t("voices.loadingMyClones")}</p>
        ) : (
          renderVoiceTable(myVoices?.items, t("voices.myClonesEmpty"))
        )}
      </div>

      <div className="card">
        <h3>{t("voices.marketplace")}</h3>
        {marketLoading ? (
          <p className="status">{t("voices.loadingMarketplace")}</p>
        ) : (
          renderVoiceTable(marketVoices?.items, t("voices.marketplaceEmpty"))
        )}
      </div>

      <div className="card">
        <div className="field">
          <label>{t("voices.selectedReferenceId")}</label>
          <input value={referenceId} onChange={(e) => setReferenceId(e.target.value)} />
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={previewVoice}>
            {t("voices.previewVoice")}
          </button>
          <button type="button" className="btn secondary" onClick={() => referenceId && startPolling(referenceId)}>
            {t("voices.checkTraining")}
          </button>
          <button type="button" className="btn secondary" onClick={loadVoices}>
            {t("voices.refreshLists")}
          </button>
        </div>
        {previewUrls.selected && <audio controls className="role-voice-player" src={previewUrls.selected} />}
        {previewDownloadIds.selected && (
          <TrackedDownloadLink
            audioKey={previewDownloadIds.selected}
            className="btn secondary"
            href={audioDownloadUrl(previewDownloadIds.selected, t("voices.selectedPreviewText"))}
          >
            {t("voices.downloadPreview")}
          </TrackedDownloadLink>
        )}
        {pollingId && (
          <p className="status">{t("voices.polling", { id: pollingId, status: pollStatus })}</p>
        )}
      </div>

      <div className="card">
        <h3>{t("voices.updateDelete")}</h3>
        <div className="field">
          <label>{t("common.title")}</label>
          <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>{t("common.description")}</label>
          <input value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
        </div>
        <div className="actions">
          <button type="button" className="btn secondary" onClick={updateVoice}>
            {t("voices.updateMetadata")}
          </button>
          <button type="button" className="btn danger" onClick={deleteVoice}>
            {t("voices.deleteVoice")}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>{t("voices.createClone")}</h3>
        <div className="field">
          <label>{t("common.title")}</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>{t("common.description")}</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label>{t("voices.sampleFiles")}</label>
          <input type="file" accept="audio/*" multiple onChange={(e) => onFilesSelected(e.target.files)} />
        </div>
        {pendingFiles.map((file, idx) => (
          <div key={file.name} className="field">
            <label>{t("voices.transcriptFor", { name: file.name })}</label>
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
          {t("voices.createCloneBtn")}
        </button>
        <p className="status">{t("voices.trainedOnlyHint")}</p>
      </div>

      {error && <p className="status error">{error}</p>}
    </div>
  );
}