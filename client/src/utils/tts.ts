import type { FishTTSRequest, VoiceBinding } from "@voxweaver/shared";
import { getT } from "../i18n";
import { apiFetch } from "./api";

export type InstantCloneInput = {
  files: File[];
  transcripts: string[];
};

export async function synthesizeViaApi(
  text: string,
  voiceBinding: VoiceBinding,
  fishParams: Partial<FishTTSRequest>,
  instantClone?: InstantCloneInput,
  fishModel?: string
): Promise<{ download_id: string; audio_path?: string; fish_model?: string }> {
  if (voiceBinding.type === "instant_clone") {
    const refs = voiceBinding.references ?? [];
    if (refs.length && refs.every((r) => r.file_id)) {
      return apiFetch("/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice_binding: voiceBinding,
          fish_params: { ...fishParams, text },
          ...(fishModel ? { fish_model: fishModel } : {}),
        }),
      });
    }
    if (!instantClone?.files.length) {
      throw new Error(getT("voiceBinding.instantCloneRequired"));
    }
    const form = new FormData();
    form.append("text", text);
    form.append("fish_params", JSON.stringify({ ...fishParams, text }));
    if (fishModel) form.append("fish_model", fishModel);
    instantClone.files.forEach((f) => form.append("reference_files[]", f));
    instantClone.transcripts.forEach((t) => form.append("reference_transcripts[]", t));
    return apiFetch("/tts-msgpack", { method: "POST", body: form });
  }

  return apiFetch("/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      voice_binding: voiceBinding,
      fish_params: { ...fishParams, text },
      ...(fishModel ? { fish_model: fishModel } : {}),
    }),
  });
}

export async function uploadReferenceAudio(
  file: File
): Promise<{ file_id: string; filename: string }> {
  const form = new FormData();
  form.append("file", file);
  return apiFetch("/uploads/reference", { method: "POST", body: form });
}