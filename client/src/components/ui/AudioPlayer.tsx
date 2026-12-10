import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn } from "../../lib/utils";
import { TrackedDownloadLink } from "../TrackedDownloadLink";
import { Slider } from "./Slider";

const SPEEDS = [1, 1.25, 1.5, 0.75] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export type AudioPlayerProps = {
  src: string;
  title?: string;
  subtitle?: string;
  downloadHref?: string;
  audioKey?: string;
  compact?: boolean;
  autoPlay?: boolean;
  className?: string;
};

export function AudioPlayer({
  src,
  title,
  subtitle,
  downloadHref,
  audioKey,
  compact = false,
  autoPlay = false,
  className,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(0);
    setDuration(0);
    setPlaying(false);
    el.playbackRate = SPEEDS[speedIdx];
    if (autoPlay) {
      el.play().catch(() => undefined);
    }
  }, [src, autoPlay]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIdx];
    }
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  const seek = (vals: number[]) => {
    const el = audioRef.current;
    if (!el || !vals.length) return;
    el.currentTime = vals[0];
    setCurrentTime(vals[0]);
  };

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]",
        compact ? "px-2.5 py-1.5" : "px-3.5 py-2.5",
        className
      )}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause" : "Play"}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm shadow-indigo-500/25 transition hover:bg-[var(--accent-hover)] cursor-pointer",
          compact ? "h-7 w-7" : "h-9 w-9"
        )}
      >
        {playing ? (
          <Pause className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
        ) : (
          <Play className={cn(compact ? "h-3.5 w-3.5" : "h-4 w-4", "translate-x-[1px]")} />
        )}
      </button>

      <div className="min-w-0 flex-1">
        {(title || subtitle) && !compact && (
          <div className="mb-1 flex items-baseline gap-2 truncate">
            {title && (
              <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                {title}
              </span>
            )}
            {subtitle && (
              <span className="truncate text-[11px] text-[var(--text-muted)]">{subtitle}</span>
            )}
          </div>
        )}
        <div className="flex items-center gap-2.5">
          <span className="w-10 shrink-0 text-right font-mono text-[11px] text-[var(--text-muted)]">
            {formatTime(currentTime)}
          </span>
          <Slider
            value={[Math.min(currentTime, duration || 0)]}
            max={duration > 0 ? duration : 1}
            step={0.05}
            onValueChange={seek}
            aria-label="Audio progress"
            className="flex-1"
          />
          <span className="w-10 shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {!compact && (
        <button
          type="button"
          onClick={cycleSpeed}
          title="Playback speed"
          className="h-7 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {SPEEDS[speedIdx]}x
        </button>
      )}

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "Unmute" : "Mute"}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>

      {downloadHref &&
        (audioKey ? (
          <TrackedDownloadLink
            audioKey={audioKey}
            href={downloadHref}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
          </TrackedDownloadLink>
        ) : (
          <a
            href={downloadHref}
            download
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
        ))}
    </div>
  );
}
