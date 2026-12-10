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
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateRef = useRef(onUpdate);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);

  onUpdateRef.current = onUpdate;
  onReadyRef.current = onReady;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!modelId) return;

    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      pollRef.current = setTimeout(() => void poll(), 3000);
    };

    const poll = async () => {
      try {
        const voice = await apiFetch<FishVoice>(`/voices/${encodeURIComponent(modelId)}`);
        if (cancelled) return;
        const state = voice.state ?? "unknown";
        onUpdateRef.current(state);
        if (state === "trained") {
          onReadyRef.current(voice);
          return;
        }
        if (state === "failed") {
          onErrorRef.current("Voice training failed");
          return;
        }
        scheduleNext();
      } catch (e) {
        if (cancelled) return;
        onErrorRef.current(e instanceof Error ? e.message : String(e));
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (pollRef.current) {
        clearTimeout(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [modelId]);
}