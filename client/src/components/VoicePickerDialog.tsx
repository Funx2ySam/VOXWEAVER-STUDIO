import { useEffect, useState } from "react";
import { AudioLines, Check, Loader2, Play, Search, Sparkles } from "lucide-react";
import type { VoiceBinding, VoiceRegistryEntry } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { usePlayerStore } from "../stores/player";
import { useSettingsStore } from "../stores/settings";
import { apiFetch, downloadUrl } from "../utils/api";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/Tabs";

type FishVoice = {
  _id?: string;
  title?: string;
  state?: string;
  description?: string;
  visibility?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (binding: VoiceBinding) => void;
};

export function VoicePickerDialog({ open, onOpenChange, onSelect }: Props) {
  const { locale } = useI18n();
  const fishModel = useSettingsStore((s) => s.fishModel);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const [tab, setTab] = useState("registry");
  const [query, setQuery] = useState("");
  const [registry, setRegistry] = useState<VoiceRegistryEntry[]>([]);
  const [myVoices, setMyVoices] = useState<FishVoice[]>([]);
  const [marketVoices, setMarketVoices] = useState<FishVoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const zh = locale === "zh";

  const loadTab = async (activeTab: string, searchTitle = "") => {
    setLoading(true);
    setError("");
    try {
      if (activeTab === "registry") {
        const res = await apiFetch<{ items: VoiceRegistryEntry[] }>("/voices/registry");
        setRegistry(res.items ?? []);
      } else if (activeTab === "mine") {
        const qs = new URLSearchParams({ self_only: "true", page_size: "30" });
        if (searchTitle.trim()) qs.set("title", searchTitle.trim());
        const res = await apiFetch<{ items?: FishVoice[] }>(`/voices?${qs.toString()}`);
        setMyVoices(res.items ?? []);
      } else {
        const qs = new URLSearchParams({ self_only: "false", page_size: "24" });
        if (searchTitle.trim()) qs.set("title", searchTitle.trim());
        const res = await apiFetch<{ items?: FishVoice[] }>(`/voices?${qs.toString()}`);
        setMarketVoices(res.items ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadTab(tab, query);
    }
  }, [open, tab]);

  const previewVoice = async (id: string, title: string, sampleText?: string) => {
    setPreviewingId(id);
    setError("");
    try {
      const res = await apiFetch<{ download_id: string }>(`/voices/${encodeURIComponent(id)}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text:
            sampleText ||
            (zh
              ? "你好，欢迎使用 VoxWeaver Studio 语音工作站。"
              : "Hello, welcome to VoxWeaver Studio."),
          fish_model: fishModel,
        }),
      });
      playTrack({
        url: downloadUrl(res.download_id),
        title,
        subtitle: `${fishModel} · ${id.slice(0, 10)}`,
        downloadHref: downloadUrl(res.download_id),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPreviewingId(null);
    }
  };

  const filteredRegistry = query.trim()
    ? registry.filter((r) =>
        `${r.title} ${r.role_name ?? ""} ${r.model_id} ${r.voice_style ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    : registry;

  const stateBadge = (state?: string) => {
    if (state === "trained") return <Badge variant="success">trained</Badge>;
    if (state === "training" || state === "created")
      return <Badge variant="warning">{state}</Badge>;
    if (state === "failed") return <Badge variant="danger">failed</Badge>;
    return <Badge>{state ?? "unknown"}</Badge>;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(94vw,760px)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AudioLines className="h-4 w-4 text-[var(--cyan)]" />
            {zh ? "选择音色" : "Select Voice"}
          </DialogTitle>
          <DialogDescription>
            {zh
              ? "直接从本地克隆记录、我的 Fish 音色或公共音色库试听并选择，无需手填 ID。"
              : "Browse, audition, and bind voices from your local registry, personal clones, or Fish marketplace."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col overflow-hidden p-5 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Tabs value={tab} onValueChange={setTab} className="w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="registry">
                    {zh ? "本地克隆" : "Local Registry"}
                  </TabsTrigger>
                  <TabsTrigger value="mine">{zh ? "我的音色" : "My Voices"}</TabsTrigger>
                  <TabsTrigger value="market">{zh ? "音色广场" : "Marketplace"}</TabsTrigger>
                </TabsList>

                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadTab(tab, query);
                  }}
                >
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={zh ? "搜索名称或 ID..." : "Search title or ID..."}
                      className="h-8 w-48 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="sm">
                    {zh ? "搜索" : "Search"}
                  </Button>
                </form>
              </div>

              {error && (
                <div className="mt-3 rounded-lg border border-red-500/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {error}
                </div>
              )}

              <div className="mt-3 max-h-[52vh] overflow-y-auto pr-1">
                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--cyan)]" />
                    {zh ? "加载音色列表中..." : "Loading voices..."}
                  </div>
                ) : (
                  <>
                    <TabsContent value="registry" className="mt-0 space-y-2">
                      {!filteredRegistry.length ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                          {zh
                            ? "暂无本地克隆记录，可切换到「我的音色」或「音色广场」选择。"
                            : "No local clone entries yet. Try My Voices or Marketplace."}
                        </div>
                      ) : (
                        filteredRegistry.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 transition hover:border-[var(--border-strong)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                  {entry.role_name || entry.title}
                                </span>
                                {stateBadge(entry.state)}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                <span className="font-mono">{entry.model_id}</span>
                                {entry.voice_style && (
                                  <span className="truncate text-[var(--cyan)]">
                                    [{entry.voice_style}]
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {entry.state === "trained" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={previewingId === entry.model_id}
                                  onClick={() =>
                                    previewVoice(entry.model_id, entry.title, entry.sample_text)
                                  }
                                >
                                  {previewingId === entry.model_id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  {zh ? "试听" : "Play"}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                onClick={() => {
                                  const state =
                                    entry.state === "trained" ||
                                    entry.state === "training" ||
                                    entry.state === "failed"
                                      ? entry.state
                                      : "created";
                                  onSelect({
                                    type: "persistent_clone",
                                    model_id: entry.model_id,
                                    title: entry.title || entry.role_name || entry.model_id,
                                    state,
                                    label: entry.title || entry.role_name || entry.model_id,
                                  });
                                  onOpenChange(false);
                                }}
                              >
                                <Check className="h-3.5 w-3.5" />
                                {zh ? "使用" : "Use"}
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </TabsContent>

                    {(["mine", "market"] as const).map((tabKey) => {
                      const list = tabKey === "mine" ? myVoices : marketVoices;
                      return (
                        <TabsContent key={tabKey} value={tabKey} className="mt-0 space-y-2">
                          {!list.length ? (
                            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                              {zh ? "未找到匹配的音色。" : "No matching voices found."}
                            </div>
                          ) : (
                            list.map((voice) => {
                              if (!voice._id) return null;
                              const id = voice._id;
                              const title = voice.title || id;
                              return (
                                <div
                                  key={id}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 transition hover:border-[var(--border-strong)]"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                        {title}
                                      </span>
                                      {voice.state && stateBadge(voice.state)}
                                    </div>
                                    <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                                      {id}
                                    </div>
                                    {voice.description && (
                                      <p className="mt-1 mb-0 line-clamp-1 text-xs text-[var(--text-secondary)]">
                                        {voice.description}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={previewingId === id}
                                      onClick={() => previewVoice(id, title)}
                                    >
                                      {previewingId === id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Play className="h-3.5 w-3.5" />
                                      )}
                                      {zh ? "试听" : "Play"}
                                    </Button>
                                    <Button
                                      size="sm"
                                      onClick={() => {
                                        onSelect({
                                          type: "reference_id",
                                          reference_id: id,
                                          label: title,
                                        });
                                        onOpenChange(false);
                                      }}
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      {zh ? "使用" : "Use"}
                                    </Button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </TabsContent>
                      );
                    })}
                  </>
                )}
              </div>
            </Tabs>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
