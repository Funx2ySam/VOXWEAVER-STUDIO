import { useEffect, useMemo, useState } from "react";
import type { HistoryItem } from "@voxweaver/shared";
import { ChevronDown, Clock, History, Loader2, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardContent } from "../components/ui";
import { useI18n } from "../i18n";
import { apiFetch } from "../utils/api";

function modeBadgeVariant(mode: string): "default" | "info" | "warning" | "secondary" {
  if (mode === "studio" || mode === "multi_role") return "info";
  if (mode === "batch") return "warning";
  return "secondary";
}

export function HistoryPage() {
  const { t } = useI18n();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<{ items: HistoryItem[] }>("/history");
      setItems(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const remove = async (id: string) => {
    const previous = items;
    setItems((prev) => prev.filter((item) => item.id !== id));
    try {
      await apiFetch(`/history/${id}`, { method: "DELETE" });
      toast.success(t("history.delete"));
    } catch (e) {
      setItems(previous);
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(msg);
    }
  };

  const modes = useMemo(() => {
    const set = new Set(items.map((i) => i.mode));
    return ["all", ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (modeFilter !== "all" && item.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.mode.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [items, modeFilter, query]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-[var(--foreground)]">
            <History className="h-5 w-5 text-[var(--primary)]" />
            {t("history.title")}
            <Badge variant="secondary" className="ml-1 text-xs">
              {items.length}
            </Badge>
          </h1>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t("history.retention")}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={load} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeFilter(m)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                modeFilter === m
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                  : "bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              }`}
            >
              {m === "all" ? "All" : m}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter history..."
            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:border-[var(--primary)] focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* List */}
      {loading && !items.length ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted-foreground)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading...
        </div>
      ) : !filtered.length ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] py-16 text-center">
          <History className="mb-3 h-8 w-8 text-[var(--muted-foreground)]/40" />
          <p className="text-sm text-[var(--muted-foreground)]">No history records found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Card key={item.id} className="overflow-hidden">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">
                        {item.title}
                      </h3>
                      <Badge variant={modeBadgeVariant(item.mode)} className="text-[10px]">
                        {item.mode}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(item.created_at).toLocaleString()}</span>
                      <span className="font-mono text-[11px] opacity-60">· {item.id}</span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => remove(item.id)}
                    className="h-8 gap-1.5 text-xs text-[var(--muted-foreground)] hover:bg-red-500/10 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("history.delete")}
                  </Button>
                </div>

                <details className="group mt-3 rounded-lg border border-[var(--border)]/70 bg-[var(--background)]/50">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                    <span>{t("history.details")}</span>
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-[var(--border)]/60 p-3">
                    <pre className="max-h-72 overflow-auto font-mono text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                      {JSON.stringify(item, null, 2)}
                    </pre>
                  </div>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
