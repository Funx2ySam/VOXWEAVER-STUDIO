import { useEffect, useMemo, useRef, useState } from "react";
import type { VoiceRegistryEntry } from "@voxweaver/shared";
import { formatRoleStylePrefix } from "@voxweaver/shared";
import {
  Check,
  Copy,
  Download,
  Globe,
  HardDrive,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TrackedDownloadLink } from "../components/TrackedDownloadLink";
import {
  AudioPlayer,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { usePlayerStore } from "../stores/player";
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

function stateVariant(state?: string): "success" | "warning" | "destructive" | "secondary" {
  if (state === "trained") return "success";
  if (state === "training" || state === "created") return "warning";
  if (state === "failed") return "destructive";
  return "secondary";
}

export function VoicesPage() {
  const { t } = useI18n();
  const playTrack = usePlayerStore((s) => s.playTrack);
  const [registry, setRegistry] = useState<VoiceRegistryEntry[]>([]);
  const [myVoices, setMyVoices] = useState<VoicesList | null>(null);
  const [marketVoices, setMarketVoices] = useState<VoicesList | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("registry");

  // Create clone state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [transcripts, setTranscripts] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [creating, setCreating] = useState(false);

  // Selected voice inspector state
  const [referenceId, setReferenceId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Polling & preview state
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
      const market = await apiFetch<VoicesList>("/voices?self_only=false&page_size=24");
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

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      toast.success("Reference ID copied");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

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
          toast[voice.state === "trained" ? "success" : "error"](
            `${modelId}: ${voice.state}`
          );
          await loadVoices();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }, 3000);
  };

  const createClone = async () => {
    if (!pendingFiles.length || !title) return;
    setCreating(true);
    setError("");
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
      setTitle("");
      setDescription("");
      if (result._id) {
        setReferenceId(result._id);
        startPolling(result._id);
      }
      toast.success(t("voices.createCloneBtn"));
      await loadVoices();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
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
      const url = downloadUrl(result.download_id);
      setPreviewUrls((prev) => ({ ...prev, [entry.id]: url }));
      setPreviewDownloadIds((prev) => ({ ...prev, [entry.id]: result.download_id }));
      const store = usePendingAudioStore.getState();
      const previousId = previewDownloadIds[entry.id];
      if (previousId) store.unregister(previousId);
      const label = entry.sample_text ?? entry.role_name ?? t("voices.previewFallback");
      store.register(result.download_id, label, "voices", { reset: true });
      playTrack({
        url,
        title: entry.role_name ?? entry.title,
        subtitle: entry.model_id,
        downloadHref: audioDownloadUrl(result.download_id, label),
        audioKey: result.download_id,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setPreviewLoading((prev) => ({ ...prev, [entry.id]: false }));
    }
  };

  const previewVoiceById = async (targetId: string, labelTitle?: string) => {
    if (!targetId) return;
    setPreviewLoading((prev) => ({ ...prev, [targetId]: true }));
    setError("");
    const previewText = t("voices.selectedPreviewText");
    try {
      const result = await apiFetch<{ download_id: string }>(`/voices/${targetId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: previewText,
          fish_model: useSettingsStore.getState().fishModel,
        }),
      });
      const url = downloadUrl(result.download_id);
      setPreviewUrls((prev) => ({ ...prev, selected: url }));
      setPreviewDownloadIds((prev) => ({ ...prev, selected: result.download_id }));
      const store = usePendingAudioStore.getState();
      const previousId = previewDownloadIds.selected;
      if (previousId) store.unregister(previousId);
      store.register(result.download_id, previewText, "voices", { reset: true });
      playTrack({
        url,
        title: labelTitle || targetId,
        subtitle: previewText,
        downloadHref: audioDownloadUrl(result.download_id, previewText),
        audioKey: result.download_id,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    } finally {
      setPreviewLoading((prev) => ({ ...prev, [targetId]: false }));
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
      toast.success(t("voices.updateMetadata"));
      await loadVoices();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    }
  };

  const deleteVoice = async () => {
    if (!referenceId) return;
    try {
      await apiFetch(`/voices/${referenceId}`, { method: "DELETE" });
      setReferenceId("");
      setEditTitle("");
      setEditDescription("");
      toast.success(t("voices.deleteVoice"));
      await loadVoices();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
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
      toast.success(t("voices.removeRecord"));
    } catch (e) {
      setRegistry(previous);
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    }
  };

  const onFilesSelected = (files: FileList | File[] | null) => {
    if (!files) return;
    const list = Array.from(files);
    if (!list.length) return;
    setPendingFiles((prev) => [...prev, ...list]);
    setTranscripts((prev) => [...prev, ...list.map(() => "")]);
  };

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
    setTranscripts((prev) => prev.filter((_, i) => i !== idx));
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredRegistry = useMemo(() => {
    if (!q) return registry;
    return registry.filter(
      (e) =>
        (e.role_name ?? "").toLowerCase().includes(q) ||
        (e.title ?? "").toLowerCase().includes(q) ||
        e.model_id.toLowerCase().includes(q) ||
        (e.voice_style ?? "").toLowerCase().includes(q)
    );
  }, [registry, q]);

  const filterFishList = (items?: FishVoice[]) => {
    if (!items) return [];
    if (!q) return items;
    return items.filter(
      (v) =>
        (v.title ?? "").toLowerCase().includes(q) ||
        (v._id ?? "").toLowerCase().includes(q) ||
        (v.description ?? "").toLowerCase().includes(q)
    );
  };

  const filteredMyVoices = useMemo(() => filterFishList(myVoices?.items), [myVoices, q]);
  const filteredMarketVoices = useMemo(() => filterFishList(marketVoices?.items), [marketVoices, q]);

  const selectVoice = (voice: { id: string; title?: string; description?: string }) => {
    setReferenceId(voice.id);
    setEditTitle(voice.title ?? "");
    setEditDescription(voice.description ?? "");
  };

  const renderFishVoiceGrid = (items: FishVoice[], loading: boolean, loadingLabel: string, emptyLabel: string) => {
    if (loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--muted-foreground)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          {loadingLabel}
        </div>
      );
    }
    if (!items.length) {
      return (
        <div className="rounded-xl border border-dashed border-[var(--border)] py-12 text-center text-sm text-[var(--muted-foreground)]">
          {emptyLabel}
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((voice) => {
          const id = voice._id ?? "";
          const isSelected = id && referenceId === id;
          return (
            <div
              key={id}
              className={`group flex flex-col justify-between rounded-xl border p-4 transition-all ${
                isSelected
                  ? "border-[var(--primary)] bg-[var(--primary)]/5 shadow-sm"
                  : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/40"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {voice.title ?? t("common.untitled")}
                    </h4>
                    <button
                      type="button"
                      onClick={() => id && copyId(id)}
                      className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      title={id}
                    >
                      <span className="max-w-[180px] truncate">{id}</span>
                      {copiedId === id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3 opacity-60" />
                      )}
                    </button>
                  </div>
                  <Badge variant={stateVariant(voice.state)} className="shrink-0 text-[10px]">
                    {voice.state ?? t("common.unknown")}
                  </Badge>
                </div>
                {voice.description && (
                  <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">
                    {voice.description}
                  </p>
                )}
              </div>

              <div className="mt-3 flex items-center gap-2 border-t border-[var(--border)]/60 pt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!id || !!previewLoading[id]}
                  onClick={() => id && previewVoiceById(id, voice.title)}
                  className="h-7 flex-1 gap-1.5 text-xs"
                >
                  {previewLoading[id] ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {t("common.preview")}
                </Button>
                <Button
                  size="sm"
                  variant={isSelected ? "default" : "outline"}
                  onClick={() =>
                    id && selectVoice({ id, title: voice.title, description: voice.description })
                  }
                  className="h-7 flex-1 text-xs"
                >
                  {t("common.use")}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--foreground)]">
            <Mic className="h-5 w-5 text-[var(--primary)]" />
            {t("voices.title")}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t("voices.registryHint")}</p>
        </div>
        <div className="flex items-center gap-2">
          {syncingStates && (
            <Badge variant="outline" className="gap-1.5 text-xs">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t("voices.syncingStates")}
            </Badge>
          )}
          <Button variant="secondary" size="sm" onClick={loadVoices} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
            {t("voices.refreshLists")}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {error}
        </div>
      )}

      {pollingId && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{t("voices.polling", { id: pollingId, status: pollStatus })}</span>
        </div>
      )}

      {/* Main Split: Tabs on Left, Inspector on Right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 cols: Voice Libraries & Create Clone */}
        <div className="lg:col-span-8">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="registry" className="gap-1.5">
                  <HardDrive className="h-3.5 w-3.5" />
                  {t("voices.registryTitle")}
                  <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                    {registry.length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="mine" className="gap-1.5">
                  <User className="h-3.5 w-3.5" />
                  {t("voices.myClones")}
                  <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                    {myVoices?.items?.length ?? 0}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="market" className="gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  {t("voices.marketplace")}
                </TabsTrigger>
                <TabsTrigger value="create" className="gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  {t("voices.createClone")}
                </TabsTrigger>
              </TabsList>

              {activeTab !== "create" && (
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search voices / ID..."
                    className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Tab 1: Local Registry */}
            <TabsContent value="registry" className="mt-0">
              {registryLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--muted-foreground)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("voices.loadingRegistry")}
                </div>
              ) : !filteredRegistry.length ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] py-12 text-center text-sm text-[var(--muted-foreground)]">
                  {t("voices.registryEmpty")}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredRegistry.map((entry) => {
                    const isSelected = referenceId === entry.model_id;
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 transition-all ${
                          isSelected
                            ? "border-[var(--primary)] bg-[var(--primary)]/5"
                            : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/40"
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="truncate text-sm font-semibold text-[var(--foreground)]">
                                {entry.role_name ?? entry.title}
                              </h4>
                              <div className="mt-0.5 flex items-center gap-2">
                                {entry.role_id && (
                                  <Badge variant="outline" className="font-mono text-[10px]">
                                    {entry.role_id}
                                  </Badge>
                                )}
                                <button
                                  type="button"
                                  onClick={() => copyId(entry.model_id)}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                                >
                                  <span className="max-w-[140px] truncate">{entry.model_id}</span>
                                  {copiedId === entry.model_id ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3 opacity-60" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <Badge variant={stateVariant(entry.state)} className="shrink-0 text-[10px]">
                              {entry.state ?? t("common.unknown")}
                            </Badge>
                          </div>

                          {entry.voice_style && (
                            <div className="rounded-md bg-[var(--secondary)]/60 px-2 py-1 font-mono text-[11px] text-[var(--primary)]">
                              {formatRoleStylePrefix(entry.voice_style)}
                            </div>
                          )}
                          {entry.sample_text && (
                            <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">
                              {entry.sample_text}
                            </p>
                          )}

                          {/* Audio previews */}
                          {entry.audition_download_id && (
                            <div className="space-y-1.5 pt-1">
                              <AudioPlayer
                                src={downloadUrl(entry.audition_download_id)}
                                compact
                                title={entry.role_name ?? entry.title}
                                downloadHref={audioDownloadUrl(
                                  entry.audition_download_id,
                                  entry.sample_text ?? entry.role_name ?? t("voices.auditionFallback")
                                )}
                              />
                            </div>
                          )}

                          {previewUrls[entry.id] && (
                            <div className="space-y-1.5 pt-1">
                              <AudioPlayer
                                src={previewUrls[entry.id]}
                                compact
                                title={`${entry.role_name ?? entry.title} · Preview`}
                                downloadHref={
                                  previewDownloadIds[entry.id]
                                    ? audioDownloadUrl(
                                        previewDownloadIds[entry.id],
                                        entry.sample_text ?? entry.role_name ?? t("voices.previewFallback")
                                      )
                                    : undefined
                                }
                              />
                            </div>
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border)]/60 pt-3">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!!previewLoading[entry.id] || entry.state !== "trained"}
                            onClick={() => previewRegistryVoice(entry)}
                            className="h-7 gap-1 text-xs"
                          >
                            {previewLoading[entry.id] ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3" />
                            )}
                            {previewLoading[entry.id] ? t("voices.generating") : t("voices.previewClone")}
                          </Button>
                          <Button
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            onClick={() => selectVoice({ id: entry.model_id, title: entry.title })}
                            className="h-7 text-xs"
                          >
                            {t("common.use")}
                          </Button>
                          {entry.state !== "trained" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => startPolling(entry.model_id)}
                              className="h-7 gap-1 text-xs"
                            >
                              <RefreshCw className="h-3 w-3" />
                              {t("voices.refreshState")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeRegistryEntry(entry.id)}
                            className="ml-auto h-7 w-7 p-0 text-[var(--muted-foreground)] hover:text-red-400"
                            title={t("voices.removeRecord")}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* Tab 2: My Clones */}
            <TabsContent value="mine" className="mt-0">
              {renderFishVoiceGrid(
                filteredMyVoices,
                myVoicesLoading,
                t("voices.loadingMyClones"),
                t("voices.myClonesEmpty")
              )}
            </TabsContent>

            {/* Tab 3: Marketplace */}
            <TabsContent value="market" className="mt-0">
              {renderFishVoiceGrid(
                filteredMarketVoices,
                marketLoading,
                t("voices.loadingMarketplace"),
                t("voices.marketplaceEmpty")
              )}
            </TabsContent>

            {/* Tab 4: Create Clone */}
            <TabsContent value="create" className="mt-0">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                    {t("voices.createClone")}
                  </CardTitle>
                  <CardDescription>{t("voices.trainedOnlyHint")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--muted-foreground)]">
                        {t("common.title")}
                      </label>
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Narrator Warm"
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--muted-foreground)]">
                        {t("common.description")}
                      </label>
                      <input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Optional voice notes..."
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Audio Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      onFilesSelected(e.dataTransfer.files);
                    }}
                    className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                      dragOver
                        ? "border-[var(--primary)] bg-[var(--primary)]/10"
                        : "border-[var(--border)] bg-[var(--background)]/50 hover:border-[var(--primary)]/50"
                    }`}
                  >
                    <Upload className="mb-2 h-6 w-6 text-[var(--muted-foreground)]" />
                    <p className="text-sm font-medium text-[var(--foreground)]">
                      {t("voices.sampleFiles")}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      WAV / MP3 / M4A · 10–30s clean speech recommended
                    </p>
                    <input
                      type="file"
                      accept="audio/*"
                      multiple
                      onChange={(e) => onFilesSelected(e.target.files)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </div>

                  {pendingFiles.length > 0 && (
                    <div className="space-y-2.5">
                      {pendingFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[var(--foreground)]">
                              {t("voices.transcriptFor", { name: file.name })}
                            </span>
                            <button
                              type="button"
                              onClick={() => removePendingFile(idx)}
                              className="text-[var(--muted-foreground)] hover:text-red-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <input
                            value={transcripts[idx] ?? ""}
                            onChange={(e) => {
                              const next = [...transcripts];
                              next[idx] = e.target.value;
                              setTranscripts(next);
                            }}
                            placeholder={t("voices.referenceTranscript", { n: idx + 1 })}
                            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <Button
                    onClick={createClone}
                    disabled={creating || !title.trim() || !pendingFiles.length}
                    className="w-full gap-2"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    {t("voices.createCloneBtn")}
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right 4 cols: Selected Voice Inspector */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="sticky top-6">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Volume2 className="h-4 w-4 text-[var(--primary)]" />
                {t("voices.selectedReferenceId")}
              </CardTitle>
              <CardDescription className="text-xs">
                Preview, check training state, or edit metadata
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <input
                  value={referenceId}
                  onChange={(e) => setReferenceId(e.target.value)}
                  placeholder="reference_id / model_id"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 font-mono text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  disabled={!referenceId || !!previewLoading[referenceId]}
                  onClick={() => previewVoiceById(referenceId, editTitle || referenceId)}
                  className="gap-1.5"
                >
                  {previewLoading[referenceId] ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {t("voices.previewVoice")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!referenceId}
                  onClick={() => referenceId && startPolling(referenceId)}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t("voices.checkTraining")}
                </Button>
              </div>

              {previewUrls.selected && (
                <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-2.5">
                  <AudioPlayer
                    src={previewUrls.selected}
                    compact
                    title={editTitle || referenceId}
                  />
                  {previewDownloadIds.selected && (
                    <TrackedDownloadLink
                      audioKey={previewDownloadIds.selected}
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--primary)] hover:underline"
                      href={audioDownloadUrl(
                        previewDownloadIds.selected,
                        t("voices.selectedPreviewText")
                      )}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t("voices.downloadPreview")}
                    </TrackedDownloadLink>
                  )}
                </div>
              )}

              <div className="border-t border-[var(--border)] pt-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  {t("voices.updateDelete")}
                </h4>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--muted-foreground)]">{t("common.title")}</label>
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--muted-foreground)]">
                    {t("common.description")}
                  </label>
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!referenceId}
                    onClick={updateVoice}
                    className="flex-1 text-xs"
                  >
                    {t("voices.updateMetadata")}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={!referenceId}
                    onClick={deleteVoice}
                    className="gap-1 text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("voices.deleteVoice")}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
