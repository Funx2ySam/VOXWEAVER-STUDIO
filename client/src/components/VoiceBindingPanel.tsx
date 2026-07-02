import type { VoiceBinding } from "@voxweaver/shared";

type Props = {
  binding: VoiceBinding;
  onChange: (binding: VoiceBinding) => void;
};

export function VoiceBindingPanel({ binding, onChange }: Props) {
  return (
    <div className="card">
      <h3>Voice Binding</h3>
      <div className="field">
        <label>Type</label>
        <select
          value={binding.type}
          onChange={(e) => {
            const type = e.target.value;
            if (type === "default") onChange({ type: "default", label: "Default Fish Voice" });
            if (type === "reference_id") onChange({ type: "reference_id", reference_id: "" });
            if (type === "instant_clone") onChange({ type: "instant_clone", references: [] });
            if (type === "persistent_clone")
              onChange({ type: "persistent_clone", model_id: "", title: "", state: "created" });
          }}
        >
          <option value="default">Default voice</option>
          <option value="reference_id">reference_id</option>
          <option value="instant_clone">Instant clone (msgpack)</option>
          <option value="persistent_clone">Persistent clone</option>
        </select>
      </div>
      {binding.type === "reference_id" && (
        <div className="field">
          <label>reference_id</label>
          <input
            value={binding.reference_id}
            onChange={(e) => onChange({ ...binding, reference_id: e.target.value })}
          />
        </div>
      )}
      {binding.type === "persistent_clone" && (
        <>
          <div className="field">
            <label>Model ID</label>
            <input
              value={binding.model_id}
              onChange={(e) => onChange({ ...binding, model_id: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Title</label>
            <input value={binding.title} onChange={(e) => onChange({ ...binding, title: e.target.value })} />
          </div>
          <div className="field">
            <label>State</label>
            <select
              value={binding.state}
              onChange={(e) =>
                onChange({ ...binding, state: e.target.value as VoiceBinding & { type: "persistent_clone" }["state"] })
              }
            >
              <option value="created">created</option>
              <option value="training">training</option>
              <option value="trained">trained</option>
              <option value="failed">failed</option>
            </select>
          </div>
        </>
      )}
      {binding.type === "instant_clone" && (
        <p className="status">Upload reference audio files when generating TTS (handled via /api/tts-msgpack).</p>
      )}
    </div>
  );
}