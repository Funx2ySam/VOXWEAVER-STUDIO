import { X } from "lucide-react";
import { usePlayerStore } from "../stores/player";
import { AudioPlayer } from "./ui/AudioPlayer";

export function GlobalAudioBar() {
  const { track, playVersion, clear } = usePlayerStore();
  if (!track) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-strong)] bg-[var(--bg-sidebar)]/95 backdrop-blur-md lg:left-60">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5">
        <AudioPlayer
          key={`${track.url}-${playVersion}`}
          src={track.url}
          title={track.title}
          subtitle={track.subtitle}
          downloadHref={track.downloadHref}
          audioKey={track.audioKey}
          autoPlay
          className="flex-1 border-0 bg-transparent px-1 py-0"
        />
        <button
          type="button"
          onClick={clear}
          aria-label="Close player"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
