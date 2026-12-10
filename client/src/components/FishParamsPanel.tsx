import type { FishTTSRequest } from "@voxweaver/shared";
import { useI18n } from "../i18n";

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
};

export function FishParamsPanel({ params, onChange, fishModel = "s2.1-pro-free" }: Props) {
  const { t } = useI18n();
  const update = (patch: Partial<FishTTSRequest>) => onChange({ ...params, ...patch });
  const updateProsody = (patch: Partial<NonNullable<FishTTSRequest["prosody"]>>) =>
    onChange({ ...params, prosody: { ...params.prosody, ...patch } });

  return (
    <details className="card collapsible-panel">
      <summary className="collapsible-summary">
        <span className="collapsible-title">{t("fish.title", { model: fishModel })}</span>
        <span className="collapsible-hint">{t("common.expandParams")}</span>
      </summary>
      <div className="collapsible-body">
        <div className="actions">
          {PRESET_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className="btn secondary"
              onClick={() => onChange({ ...params, ...PRESETS[key], text: params.text })}
            >
              {t(`fish.presets.${key}`)}
            </button>
          ))}
          <button
            type="button"
            className="btn secondary"
            onClick={() =>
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
              })
            }
          >
            {t("common.resetDefaults")}
          </button>
        </div>
        <div className="grid-2">
          <div className="field">
            <label>{t("fish.format")}</label>
            <select
              value={params.format ?? "mp3"}
              onChange={(e) => update({ format: e.target.value as FishTTSRequest["format"] })}
            >
              <option value="mp3">mp3</option>
              <option value="wav">wav</option>
              <option value="pcm">pcm</option>
              <option value="opus">opus</option>
            </select>
          </div>
          <div className="field">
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
            <div className="field">
              <label>{t("fish.mp3Bitrate")}</label>
              <select
                value={params.mp3_bitrate ?? 128}
                onChange={(e) => update({ mp3_bitrate: Number(e.target.value) as 64 | 128 | 192 })}
              >
                <option value="64">64</option>
                <option value="128">128</option>
                <option value="192">192</option>
              </select>
            </div>
          )}
          {params.format === "opus" && (
            <div className="field">
              <label>{t("fish.opusBitrate")}</label>
              <select
                value={params.opus_bitrate ?? -1000}
                onChange={(e) =>
                  update({ opus_bitrate: Number(e.target.value) as FishTTSRequest["opus_bitrate"] })
                }
              >
                <option value="-1000">-1000</option>
                <option value="24000">24000</option>
                <option value="32000">32000</option>
                <option value="48000">48000</option>
                <option value="64000">64000</option>
              </select>
            </div>
          )}
          <div className="field">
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
          <div className="field">
            <label>
              {t("fish.temperature")} ({params.temperature ?? 0.7})
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={params.temperature ?? 0.7}
              onChange={(e) => update({ temperature: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>
              {t("fish.topP")} ({params.top_p ?? 0.7})
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={params.top_p ?? 0.7}
              onChange={(e) => update({ top_p: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>
              {t("fish.speed")} ({params.prosody?.speed ?? 1})
            </label>
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.05"
              value={params.prosody?.speed ?? 1}
              onChange={(e) => updateProsody({ speed: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>
              {t("fish.volume")} ({params.prosody?.volume ?? 0})
            </label>
            <input
              type="range"
              min="-20"
              max="20"
              step="1"
              value={params.prosody?.volume ?? 0}
              onChange={(e) => updateProsody({ volume: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{t("fish.chunkLength")}</label>
            <input
              type="number"
              min="100"
              max="300"
              value={params.chunk_length ?? 300}
              onChange={(e) => update({ chunk_length: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{t("fish.minChunkLength")}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={params.min_chunk_length ?? 50}
              onChange={(e) => update({ min_chunk_length: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{t("fish.maxNewTokens")}</label>
            <input
              type="number"
              value={params.max_new_tokens ?? 1024}
              onChange={(e) => update({ max_new_tokens: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>{t("fish.repetitionPenalty")}</label>
            <input
              type="number"
              step="0.1"
              value={params.repetition_penalty ?? 1.2}
              onChange={(e) => update({ repetition_penalty: Number(e.target.value) })}
            />
          </div>
          <div className="field">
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
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={params.normalize ?? true}
                onChange={(e) => update({ normalize: e.target.checked })}
              />{" "}
              {t("fish.normalizeText")}
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={params.prosody?.normalize_loudness ?? true}
                onChange={(e) => updateProsody({ normalize_loudness: e.target.checked })}
              />{" "}
              {t("fish.normalizeLoudness")}
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={params.condition_on_previous_chunks ?? true}
                onChange={(e) => update({ condition_on_previous_chunks: e.target.checked })}
              />{" "}
              {t("fish.conditionOnPreviousChunks")}
            </label>
          </div>
        </div>
      </div>
    </details>
  );
}