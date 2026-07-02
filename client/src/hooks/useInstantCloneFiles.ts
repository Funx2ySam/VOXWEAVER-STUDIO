import { useState } from "react";
import type { VoiceBinding } from "@voxweaver/shared";
import type { InstantCloneInput } from "../utils/tts";

export function useInstantCloneFiles() {
  const [cloneFiles, setCloneFiles] = useState<Record<string, InstantCloneInput>>({});

  const trackBinding = (key: string, binding: VoiceBinding, files?: File[]) => {
    if (binding.type !== "instant_clone" || !files?.length) return;
    setCloneFiles((prev) => ({
      ...prev,
      [key]: {
        files,
        transcripts: binding.references.map((r) => r.transcript),
      },
    }));
  };

  const getCloneInput = (key: string, binding: VoiceBinding): InstantCloneInput | undefined => {
    if (binding.type !== "instant_clone") return undefined;
    if (cloneFiles[key]) return cloneFiles[key];
    return undefined;
  };

  return { trackBinding, getCloneInput, setCloneFiles };
}