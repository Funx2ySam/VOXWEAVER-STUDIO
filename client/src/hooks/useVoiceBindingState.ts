import { useCallback, useState } from "react";
import type { VoiceBinding } from "@voxweaver/shared";
import { getT } from "../i18n";
import { applyMsgpackInput } from "./instant-clone-contract.js";
import type { InstantCloneInput } from "../utils/tts";

const defaultBinding: VoiceBinding = { type: "default", label: getT("common.defaultFishVoice") };

export function useVoiceBindingState(_scope: string) {
  const [binding, setBinding] = useState<VoiceBinding>(defaultBinding);
  const [msgpackInput, setMsgpackInput] = useState<InstantCloneInput | undefined>();

  const setBindingSafe = useCallback((next: VoiceBinding) => {
    if (next.type !== "instant_clone") setMsgpackInput(undefined);
    setBinding(next);
  }, []);

  const applyMsgpackFromPanel = useCallback((input: InstantCloneInput) => {
    if (!input.files.length) {
      setMsgpackInput(undefined);
      return;
    }
    setMsgpackInput((prev) => applyMsgpackInput(prev, input));
  }, []);

  const bindingForJsonApi = useCallback((): VoiceBinding => {
    if (binding.type === "instant_clone") {
      const refs = binding.references ?? [];
      if (!refs.length || !refs.every((r) => r.file_id)) {
        throw new Error(getT("voiceBinding.uploadRefRequired"));
      }
    }
    return binding;
  }, [binding]);

  const msgpackInputForDirectApi = useCallback((): InstantCloneInput | undefined => msgpackInput, [msgpackInput]);

  return {
    binding,
    setBinding: setBindingSafe,
    setMsgpackInput: applyMsgpackFromPanel,
    bindingForJsonApi,
    msgpackInputForDirectApi,
    clearMsgpackInput: () => setMsgpackInput(undefined),
  };
}