import { useState } from "react";
import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { FishTTSRequest } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Slider } from "./ui/Slider";
import { Switch } from "./ui/Switch";

const PRESET_KEYS = [
  "highQualityNarration",
  "quickPreview",
  "realtime",
  "longTextStable",
] as const;

const PRESETS: Record<(typeof PRESET_KEYS)[number], Partial<FishTTSRequest>> = {
  highQualityNarration: {
    format: "mp3",
    sample_rate: 44100,
    mp3_bitrate: 192,
    latency: "normal",
    temperature: 0.7,
    top_p: 0.7,
    chunk_length: 300,
    normalize: true,
    prosody: { speed: 1, volume: 0, normalize_loudness: true },
    condition_on_previous_chunks: true,
    repetition_penalty: 1.2,
  },
  quickPreview: {
    format: "mp3",
    sample_rate: 44100,
    mp3_bitrate: 128,
    latency: "balanced",
    temperature: 0.7,
    top_p: 0.7,
    chunk_length: 150,
    min_chunk_length: 50,
  },
  realtime: {
    format: "opus",
    sample_rate: 48000,
    opus_bitrate: -1000,
    latency: "low",
    chunk_length: 100,
    min_chunk_length: 30,
  },
  longTextStable: {
    format: "mp3",
    sample_rate: 44100,
    mp3_bitrate: 128,
    latency: "normal",
    temperature: 0.6,
    top_p: 0.7,
    chunk_length: 300,
    condition_on_previous_chunks: true,
    repetition_penalty: 1.2,
    early_stop_threshold: 1,
  },
};

type Props = {
  params: FishTTSRequest;
  onChange: (params: FishTTSRequest) => void;
  fishModel?: string;
  defaultOpen?: boolean;
};

export function FishParamsPanel({
  params,
  onChange,
  fishModel = "s2.1-pro-free",
  defaultOpen = false,
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const update = (patch: Partial<FishTTSRequest>) => onChange({ ...params, ...patch });
  const updateProsody = (patch: Partial<NonNullable<FishTTSRequest["prosody"]>>) =>
    onChange({ ...params, prosody: { ...params.prosody, ...patch } });

  const resetDefaults = () =>
    onChange({
      text: params.text,
      format: "mp3",
      sample_rate: 44100,
      mp3_bitrate: 128,
      latency: "normal",
      temperature: 0.7,
      top_p: 0.7,
      chunk_length: 300,
      normalize: true,
      prosody: { speed: 1, volume: 0, normalize_loudness: true },
      max_new_tokens: 1024,
      repetition_penalty: 1.2,
      min_chunk_length: 50,
      condition_on_previous_chunks: true,
      early_stop_threshold: 1,
    });

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left transition hover:bg-[var(--bg-elevated)] cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--cyan)]" />
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {t("fish.title", { model: fishModel })}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline">
            {(params.format ?? "mp3").toUpperCase()} · {params.prosody?.speed ?? 1}x
          </Badge>
          <ChevronDown
            className={cn(
              "h-4 w-4 text-[var(--text-muted)] transition-transform",
              open && "rotate-180"
            )}
          />
        </div>
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--border-subtle)] p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_KEYS.map((key) => (
              <Button
                key={key}
                variant="secondary"
                size="sm"
                onClick={() => onChange({ ...params, ...PRESETS[key], text: params.text })}
              >
                {t(`fish.presets.${key}`)}
              </Button>
            ))}
            <Button variant="ghost" size="sm" onClick={resetDefaults}>
              <RotateCcw className="h-3.5 w-3.5" />
              {t("common.resetDefaults")}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="field mb-0">
              <label>{t("fish.format")}</label>
              <select
                value={params.format ?? "mp3"}
                onChange={(e) => update({ format: e.target.value as FishTTSRequest["format"] })}
              >
                <option value="mp3">mp3</option>
                <option value="wav">wav</option>
                <option value="opus">opus</option>
                <option value="pcm">pcm</option>
              </select>
            </div>
            <div className="field mb-0">
              <label>{t("fish.sampleRate")}</label>
              <select
                value={params.sample_rate ?? ""}
                onChange={(e) => update({ sample_rate: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t("common.default")}</option>
                <option value="8000">8000</option>
                <option value="16000">16000</option>
                <option value="24000">24000</option>
                <option value="32000">32000</option>
                <option value="44100">44100</option>
                <option value="48000">48000</option>
              </select>
            </div>

            {params.format === "mp3" && (
              <div className="field mb-0">
                <label>{t("fish.mp3Bitrate")}</label>
                <select
                  value={params.mp3_bitrate ?? 128}
                  onChange={(e) => update({ mp3_bitrate: Number(e.target.value) as 64 | 128 | 192 })}
                >
                  <option value="64">64 kbps</option>
                  <option value="128">128 kbps</option>
                  <option value="192">192 kbps</option>
                </select>
              </div>
            )}

            {params.format === "opus" && (
              <div className="field mb-0">
                <label>{t("fish.opusBitrate")}</label>
                <select
                  value={params.opus_bitrate ?? -1000}
                  onChange={(e) =>
                    update({ opus_bitrate: Number(e.target.value) as FishTTSRequest["opus_bitrate"] })
                  }
                >
                  <option value="-1000">Auto (-1000)</option>
                  <option value="24000">24000</option>
                  <option value="32000">32000</option>
                  <option value="48000">48000</option>
                  <option value="64000">64000</option>
                </select>
              </div>
            )}

            <div className="field mb-0">
              <label>{t("fish.latency")}</label>
              <select
                value={params.latency ?? "normal"}
                onChange={(e) => update({ latency: e.target.value as FishTTSRequest["latency"] })}
              >
                <option value="normal">normal</option>
                <option value="balanced">balanced</option>
                <option value="low">low</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">{t("fish.speed")}</span>
                <span className="font-mono text-[var(--cyan)]">{params.prosody?.speed ?? 1}x</span>
              </div>
              <Slider
                value={[params.prosody?.speed ?? 1]}
                min={0.5}
                max={2}
                step={0.05}
                onValueChange={([v]) => updateProsody({ speed: v })}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">{t("fish.volume")}</span>
                <span className="font-mono text-[var(--cyan)]">{params.prosody?.volume ?? 0} dB</span>
              </div>
              <Slider
                value={[params.prosody?.volume ?? 0]}
                min={-20}
                max={20}
                step={1}
                onValueChange={([v]) => updateProsody({ volume: v })}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">{t("fish.temperature")}</span>
                <span className="font-mono text-[var(--cyan)]">{params.temperature ?? 0.7}</span>
              </div>
              <Slider
                value={[params.temperature ?? 0.7]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={([v]) => update({ temperature: v })}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">{t("fish.topP")}</span>
                <span className="font-mono text-[var(--cyan)]">{params.top_p ?? 0.7}</span>
              </div>
              <Slider
                value={[params.top_p ?? 0.7]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={([v]) => update({ top_p: v })}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="field mb-0">
              <label>{t("fish.chunkLength")}</label>
              <input
                type="number"
                min="100"
                max="300"
                value={params.chunk_length ?? 300}
                onChange={(e) => update({ chunk_length: Number(e.target.value) })}
              />
            </div>
            <div className="field mb-0">
              <label>{t("fish.minChunkLength")}</label>
              <input
                type="number"
                min="0"
                max="100"
                value={params.min_chunk_length ?? 50}
                onChange={(e) => update({ min_chunk_length: Number(e.target.value) })}
              />
            </div>
            <div className="field mb-0">
              <label>{t("fish.maxNewTokens")}</label>
              <input
                type="number"
                value={params.max_new_tokens ?? 1024}
                onChange={(e) => update({ max_new_tokens: Number(e.target.value) })}
              />
            </div>
            <div className="field mb-0">
              <label>{t("fish.repetitionPenalty")}</label>
              <input
                type="number"
                step="0.1"
                value={params.repetition_penalty ?? 1.2}
                onChange={(e) => update({ repetition_penalty: Number(e.target.value) })}
              />
            </div>
            <div className="field mb-0">
              <label>{t("fish.earlyStopThreshold")}</label>
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                value={params.early_stop_threshold ?? 1}
                onChange={(e) => update({ early_stop_threshold: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>{t("fish.normalizeText")}</span>
              <Switch
                checked={params.normalize ?? true}
                onCheckedChange={(checked) => update({ normalize: checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>{t("fish.normalizeLoudness")}</span>
              <Switch
                checked={params.prosody?.normalize_loudness ?? true}
                onCheckedChange={(checked) => updateProsody({ normalize_loudness: checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>{t("fish.conditionOnPreviousChunks")}</span>
              <Switch
                checked={params.condition_on_previous_chunks ?? true}
                onCheckedChange={(checked) => update({ condition_on_previous_chunks: checked })}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
