import type { InstantCloneInput } from "../utils/tts";

export function applyMsgpackInput(_prev: InstantCloneInput | undefined, next: InstantCloneInput): InstantCloneInput {
  return {
    files: next.files,
    transcripts: next.transcripts,
  };
}

export function hasMsgpackInput(input: InstantCloneInput | undefined): boolean {
  return Boolean(input?.files?.length);
}