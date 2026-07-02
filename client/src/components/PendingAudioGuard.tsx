import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";

export function PendingAudioGuard() {
  const { t } = useI18n();
  const hasUndownloaded = usePendingAudioStore((s) => s.hasUndownloaded);
  const shouldBlock = usePendingAudioStore((s) => s.items.some((item) => !item.downloaded));

  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUndownloaded()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUndownloaded]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const ok = window.confirm(t("pendingAudio.leaveConfirm"));
    if (ok) blocker.proceed?.();
    else blocker.reset?.();
  }, [blocker, t]);

  return null;
}