import type { FishTTSRequest } from "@voxweaver/shared";

const PRESETS: Record<string, Partial<FishTTSRequest>> = {
  "High-quality narration": {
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
  "Quick preview": {
    format: "mp3",
    sample_rate: 44100,
    mp3_bitrate: 128,
    latency: "balanced",
    temperature: 0.7,
    top_p: 0.7,
    chunk_length: 150,
    min_chunk_length: 50,
  },
  "Real-time": {
    format: "opus",
    sample_rate: 48000,
    opus_bitrate: -1000,
    latency: "low",
    chunk_length: 100,
    min_chunk_length: 30,
  },
  "Long-text stable": {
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
};

export function FishParamsPanel({ params, onChange }: Props) {
  const update = (patch: Partial<FishTTSRequest>) => onChange({ ...params, ...patch });
  const updateProsody = (patch: Partial<NonNullable<FishTTSRequest["prosody"]>>) =>
    onChange({ ...params, prosody: { ...params.prosody, ...patch } });

  return (
    <div className="card">
      <h3>Fish TTS Parameters (s2.1-pro-free)</h3>
      <div className="actions">
        {Object.keys(PRESETS).map((name) => (
          <button
            key={name}
            type="button"
            className="btn secondary"
            onClick={() => onChange({ ...params, ...PRESETS[name], text: params.text })}
          >
            {name}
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
          Reset defaults
        </button>
      </div>
      <div className="grid-2">
        <div className="field">
          <label>Format</label>
          <select value={params.format ?? "mp3"} onChange={(e) => update({ format: e.target.value as FishTTSRequest["format"] })}>
            <option value="mp3">mp3</option>
            <option value="wav">wav</option>
            <option value="pcm">pcm</option>
            <option value="opus">opus</option>
          </select>
        </div>
        <div className="field">
          <label>Sample rate</label>
          <select
            value={params.sample_rate ?? ""}
            onChange={(e) => update({ sample_rate: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Default</option>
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
            <label>MP3 bitrate</label>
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
            <label>Opus bitrate</label>
            <select
              value={params.opus_bitrate ?? -1000}
              onChange={(e) => update({ opus_bitrate: Number(e.target.value) as FishTTSRequest["opus_bitrate"] })}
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
          <label>Latency</label>
          <select value={params.latency ?? "normal"} onChange={(e) => update({ latency: e.target.value as FishTTSRequest["latency"] })}>
            <option value="normal">normal</option>
            <option value="balanced">balanced</option>
            <option value="low">low</option>
          </select>
        </div>
        <div className="field">
          <label>Temperature ({params.temperature ?? 0.7})</label>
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
          <label>Top P ({params.top_p ?? 0.7})</label>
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
          <label>Speed ({params.prosody?.speed ?? 1})</label>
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
          <label>Volume ({params.prosody?.volume ?? 0})</label>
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
          <label>Chunk length</label>
          <input
            type="number"
            min="100"
            max="300"
            value={params.chunk_length ?? 300}
            onChange={(e) => update({ chunk_length: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Min chunk length</label>
          <input
            type="number"
            min="0"
            max="100"
            value={params.min_chunk_length ?? 50}
            onChange={(e) => update({ min_chunk_length: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Max new tokens</label>
          <input
            type="number"
            value={params.max_new_tokens ?? 1024}
            onChange={(e) => update({ max_new_tokens: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Repetition penalty</label>
          <input
            type="number"
            step="0.1"
            value={params.repetition_penalty ?? 1.2}
            onChange={(e) => update({ repetition_penalty: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Early stop threshold</label>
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
            Normalize text
          </label>
        </div>
        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={params.prosody?.normalize_loudness ?? true}
              onChange={(e) => updateProsody({ normalize_loudness: e.target.checked })}
            />{" "}
            Normalize loudness
          </label>
        </div>
        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={params.condition_on_previous_chunks ?? true}
              onChange={(e) => update({ condition_on_previous_chunks: e.target.checked })}
            />{" "}
            Condition on previous chunks
          </label>
        </div>
      </div>
    </div>
  );
}