import { useEffect } from "react";
import { useBlocker, useLocation } from "react-router-dom";
import { useI18n } from "../i18n";
import { usePendingAudioStore } from "../stores/pending-audio";
import { pendingScopeFromPath } from "../utils/pending-audio-scope";

export function PendingAudioGuard() {
  const { t } = useI18n();
  const location = useLocation();
  const scope = pendingScopeFromPath(location.pathname);
  const shouldBlock = usePendingAudioStore(
    (s) => scope !== null && s.items.some((item) => !item.downloaded && item.scope === scope)
  );

  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!scope || !usePendingAudioStore.getState().hasUndownloaded(scope)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [scope]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const ok = window.confirm(t("pendingAudio.leaveConfirm"));
    if (ok) blocker.proceed?.();
    else blocker.reset?.();
  }, [blocker, t]);

  return null;
}