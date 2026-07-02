import { useCallback, useState } from "react";
import type { InstantCloneInput } from "../utils/tts";

export function useInstantCloneFiles(scope = "default") {
  const [cloneInput, setCloneInput] = useState<InstantCloneInput | undefined>();

  const setMsgpackFiles = useCallback((files: File[], transcripts: string[]) => {
    setCloneInput({ files, transcripts });
  }, []);

  const clearMsgpackFiles = useCallback(() => setCloneInput(undefined), []);

  const getMsgpackInput = useCallback((): InstantCloneInput | undefined => cloneInput, [cloneInput]);

  return { scope, cloneInput, setMsgpackFiles, clearMsgpackFiles, getMsgpackInput };
}