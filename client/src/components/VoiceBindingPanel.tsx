import { useState } from "react";
import type { VoiceBinding } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import type { InstantCloneInput } from "../utils/tts";
import { uploadReferenceAudio } from "../utils/tts";

export type VoiceBindingApiMode = "direct" | "upload-first";

type Props = {
  binding: VoiceBinding;
  onChange: (binding: VoiceBinding) => void;
  compact?: boolean;
  apiMode?: VoiceBindingApiMode;
  onMsgpackInput?: (input: InstantCloneInput) => void;
};

export function VoiceBindingPanel({
  binding,
  onChange,
  compact,
  apiMode = "upload-first",
  onMsgpackInput,
}: Props) {
  const { t } = useI18n();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [msgpackFiles, setMsgpackFiles] = useState<File[]>([]);
  const [msgpackTranscripts, setMsgpackTranscripts] = useState<string[]>([]);

  const handleServerUpload = async (files: FileList | null) => {
    if (!files?.length || binding.type !== "instant_clone") return;
    setUploading(true);
    setUploadError("");
    try {
      const refs = [...(binding.references ?? [])];
      for (const file of Array.from(files)) {
        const uploaded = await uploadReferenceAudio(file);
        refs.push({
          file_id: uploaded.file_id,
          filename: uploaded.filename,
          transcript: "",
        });
      }
      setMsgpackFiles([]);
      setMsgpackTranscripts([]);
      onMsgpackInput?.({ files: [], transcripts: [] });
      onChange({ ...binding, references: refs });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const handleMsgpackSelect = (files: FileList | null) => {
    if (!files?.length || binding.type !== "instant_clone" || apiMode !== "direct") return;
    const list = Array.from(files);
    const transcripts = list.map(() => "");
    setMsgpackFiles(list);
    setMsgpackTranscripts(transcripts);
    onChange({ type: "instant_clone", references: [] });
    onMsgpackInput?.({ files: list, transcripts });
  };

  const updateMsgpackTranscript = (idx: number, transcript: string) => {
    const transcripts = [...msgpackTranscripts];
    transcripts[idx] = transcript;
    setMsgpackTranscripts(transcripts);
    onMsgpackInput?.({ files: msgpackFiles, transcripts });
  };

  const wrapperClass = compact ? "" : "card";

  return (
    <div className={wrapperClass}>
      {!compact && <h3>{t("voiceBinding.title")}</h3>}
      <div className="field">
        <label>{compact ? t("voiceBinding.title") : t("common.type")}</label>
        <select
          value={binding.type}
          onChange={(e) => {
            const type = e.target.value;
            setMsgpackFiles([]);
            setMsgpackTranscripts([]);
            if (type === "default") onChange({ type: "default", label: t("common.defaultFishVoice") });
            if (type === "reference_id") onChange({ type: "reference_id", reference_id: "" });
            if (type === "instant_clone") onChange({ type: "instant_clone", references: [] });
            if (type === "persistent_clone")
              onChange({ type: "persistent_clone", model_id: "", title: "", state: "created" });
          }}
        >
          <option value="default">{t("voiceBinding.defaultVoice")}</option>
          <option value="reference_id">{t("voiceBinding.referenceId")}</option>
          <option value="instant_clone">{t("voiceBinding.instantClone")}</option>
          <option value="persistent_clone">{t("voiceBinding.persistentClone")}</option>
        </select>
      </div>
      {binding.type === "reference_id" && (
        <div className="field">
          <label>{t("voiceBinding.referenceId")}</label>
          <input
            value={binding.reference_id}
            onChange={(e) => onChange({ ...binding, reference_id: e.target.value })}
          />
        </div>
      )}
      {binding.type === "persistent_clone" && (
        <>
          <div className="field">
            <label>{t("common.modelId")}</label>
            <input
              value={binding.model_id}
              onChange={(e) => onChange({ ...binding, model_id: e.target.value })}
            />
          </div>
          <div className="field">
            <label>{t("common.title")}</label>
            <input value={binding.title} onChange={(e) => onChange({ ...binding, title: e.target.value })} />
          </div>
          <div className="field">
            <label>{t("common.state")}</label>
            <select
              value={binding.state}
              onChange={(e) =>
                onChange({
                  ...binding,
                  state: e.target.value as Extract<VoiceBinding, { type: "persistent_clone" }>["state"],
                })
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
        <>
          {apiMode === "direct" && (
            <>
              <div className="field">
                <label>{t("voiceBinding.directMsgpack")}</label>
                <input type="file" accept="audio/*" multiple onChange={(e) => handleMsgpackSelect(e.target.files)} />
              </div>
              {msgpackFiles.map((file, idx) => (
                <div key={file.name} className="field">
                  <label>{t("voiceBinding.transcriptForSample", { name: file.name })}</label>
                  <input
                    value={msgpackTranscripts[idx] ?? ""}
                    placeholder={t("voiceBinding.transcriptPlaceholder")}
                    onChange={(e) => updateMsgpackTranscript(idx, e.target.value)}
                  />
                </div>
              ))}
            </>
          )}
          <div className="field">
            <label>
              {apiMode === "direct" ? t("voiceBinding.orPreUpload") : t("voiceBinding.uploadReference")}
            </label>
            <input type="file" accept="audio/*" multiple onChange={(e) => handleServerUpload(e.target.files)} />
          </div>
          {binding.references.map((ref, idx) => (
            <div key={ref.file_id} className="field">
              <label>{t("voiceBinding.transcriptForSample", { name: ref.filename })}</label>
              <input
                value={ref.transcript}
                placeholder={t("voiceBinding.transcriptPlaceholderSample")}
                onChange={(e) => {
                  const refs = [...binding.references];
                  refs[idx] = { ...ref, transcript: e.target.value };
                  onChange({ ...binding, references: refs });
                }}
              />
            </div>
          ))}
          {uploading && <p className="status">{t("voiceBinding.uploading")}</p>}
          {uploadError && <p className="status error">{uploadError}</p>}
        </>
      )}
    </div>
  );
}