import type { ReactNode } from "react";
import { usePendingAudioStore } from "../stores/pending-audio";

type Props = {
  audioKey: string;
  href: string;
  className?: string;
  children: ReactNode;
};

export function TrackedDownloadLink({ audioKey, href, className, children }: Props) {
  const markDownloaded = usePendingAudioStore((s) => s.markDownloaded);

  return (
    <a
      className={className}
      href={href}
      download
      onClick={() => markDownloaded(audioKey)}
    >
      {children}
    </a>
  );
}