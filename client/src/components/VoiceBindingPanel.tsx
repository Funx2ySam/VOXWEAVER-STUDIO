import { useState } from "react";
import { AudioLines, Library, Trash2, Upload } from "lucide-react";
import type { VoiceBinding } from "@voxweaver/shared";
import { useI18n } from "../i18n";
import type { InstantCloneInput } from "../utils/tts";
import { uploadReferenceAudio } from "../utils/tts";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { VoicePickerDialog } from "./VoicePickerDialog";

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
  const { t, locale } = useI18n();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [msgpackFiles, setMsgpackFiles] = useState<File[]>([]);
  const [msgpackTranscripts, setMsgpackTranscripts] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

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

  const removeUploadedRef = (idx: number) => {
    if (binding.type !== "instant_clone") return;
    const next = binding.references.filter((_, i) => i !== idx);
    onChange({ ...binding, references: next });
  };

  return (
    <div className={compact ? "space-y-3" : "rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AudioLines className="h-4 w-4 text-[var(--cyan)]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {t("voiceBinding.title")}
          </span>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setPickerOpen(true)}>
          <Library className="h-3.5 w-3.5" />
          {locale === "zh" ? "浏览音色库" : "Browse Voices"}
        </Button>
      </div>

      <div className="field mb-0">
        <select
          value={binding.type}
          onChange={(e) => {
            const type = e.target.value;
            setMsgpackFiles([]);
            setMsgpackTranscripts([]);
            onMsgpackInput?.({ files: [], transcripts: [] });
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
        <div className="space-y-1.5">
          {binding.label && (
            <div className="flex items-center gap-1.5">
              <Badge variant="cyan">{binding.label}</Badge>
            </div>
          )}
          <div className="field mb-0">
            <label>{t("voiceBinding.referenceId")}</label>
            <input
              value={binding.reference_id}
              placeholder="e.g. 7f92f8afb8ec43bf81429cc1c9199cb1"
              onChange={(e) => onChange({ ...binding, reference_id: e.target.value })}
            />
          </div>
        </div>
      )}

      {binding.type === "persistent_clone" && (
        <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div className="field mb-0">
            <label>{t("common.modelId")}</label>
            <input
              value={binding.model_id}
              onChange={(e) => onChange({ ...binding, model_id: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="field mb-0">
              <label>{t("common.title")}</label>
              <input value={binding.title} onChange={(e) => onChange({ ...binding, title: e.target.value })} />
            </div>
            <div className="field mb-0">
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
          </div>
        </div>
      )}

      {binding.type === "instant_clone" && (
        <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          {apiMode === "direct" && (
            <>
              <div className="field mb-0">
                <label className="flex items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5 text-[var(--cyan)]" />
                  {t("voiceBinding.directMsgpack")}
                </label>
                <input type="file" accept="audio/*" multiple onChange={(e) => handleMsgpackSelect(e.target.files)} />
              </div>
              {msgpackFiles.map((file, idx) => (
                <div key={`${file.name}-${idx}`} className="field mb-0">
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
          <div className="field mb-0">
            <label>
              {apiMode === "direct" ? t("voiceBinding.orPreUpload") : t("voiceBinding.uploadReference")}
            </label>
            <input type="file" accept="audio/*" multiple onChange={(e) => handleServerUpload(e.target.files)} />
          </div>
          {binding.references.map((ref, idx) => (
            <div key={ref.file_id} className="space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                  {ref.filename}
                </span>
                <button
                  type="button"
                  onClick={() => removeUploadedRef(idx)}
                  aria-label="Remove reference"
                  className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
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
        </div>
      )}

      <VoicePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={(picked) => {
          setMsgpackFiles([]);
          setMsgpackTranscripts([]);
          onMsgpackInput?.({ files: [], transcripts: [] });
          onChange(picked);
        }}
      />
    </div>
  );
}
