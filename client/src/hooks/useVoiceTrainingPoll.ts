import { useEffect, useRef } from "react";
import { apiFetch } from "../utils/api";

type FishVoice = {
  _id?: string;
  state?: string;
};

export function useVoiceTrainingPoll(
  modelId: string | null,
  onUpdate: (state: string) => void,
  onReady: (voice: FishVoice) => void,
  onError: (message: string) => void
) {
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onUpdateRef = useRef(onUpdate);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);

  onUpdateRef.current = onUpdate;
  onReadyRef.current = onReady;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!modelId) return;

    const poll = async () => {
      try {
        const voice = await apiFetch<FishVoice>(`/voices/${modelId}`);
        const state = voice.state ?? "unknown";
        onUpdateRef.current(state);
        if (state === "trained" || state === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          if (state === "trained") onReadyRef.current(voice);
          if (state === "failed") onErrorRef.current("Voice training failed");
        }
      } catch (e) {
        if (pollRef.current) clearInterval(pollRef.current);
        onErrorRef.current(e instanceof Error ? e.message : String(e));
      }
    };

    void poll();
    pollRef.current = setInterval(() => void poll(), 3000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [modelId]);
}