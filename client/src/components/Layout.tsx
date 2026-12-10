import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  AudioLines,
  AudioWaveform,
  Clapperboard,
  History,
  Layers,
  Menu,
  Mic,
  Settings,
  X,
} from "lucide-react";
import { Toaster } from "sonner";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";
import { usePlayerStore } from "../stores/player";
import { useSettingsStore } from "../stores/settings";
import { useThemeStore } from "../stores/theme";
import { GlobalAudioBar } from "./GlobalAudioBar";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { PendingAudioGuard } from "./PendingAudioGuard";
import { ThemeToggle } from "./ThemeToggle";

const navItems = [
  { to: "/", key: "nav.workspace", icon: Mic },
  { to: "/studio", key: "nav.studio", icon: Clapperboard },
  { to: "/batch", key: "nav.batch", icon: Layers },
  { to: "/voices", key: "nav.voices", icon: AudioLines },
  { to: "/history", key: "nav.history", icon: History },
  { to: "/settings", key: "nav.settings", icon: Settings },
] as const;

export function Layout() {
  const { t } = useI18n();
  const theme = useThemeStore((s) => s.theme);
  const fishModel = useSettingsStore((s) => s.fishModel);
  const hasGlobalTrack = usePlayerStore((s) => !!s.track);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-md shadow-indigo-500/25">
          <AudioWaveform className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)]">
            {t("app.title")}
          </div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Audio Workstation
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  isActive
                    ? "bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-indigo-500/30"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-[var(--cyan)]" : "text-[var(--text-muted)]"
                    )}
                  />
                  <span className="truncate">{t(item.key)}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-[var(--border-subtle)] p-3 space-y-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Active Fish Engine
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--cyan)] shadow-[0_0_8px_var(--cyan)]" />
            <span className="truncate font-mono text-xs text-[var(--text-primary)]">
              {fishModel}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <PendingAudioGuard />
      <Toaster theme={theme} richColors position="bottom-right" />

      {/* Desktop Fixed Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-white">
            <AudioWaveform className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold">{t("app.title")}</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative h-full w-64 border-r border-[var(--border-strong)] bg-[var(--bg-sidebar)] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main
        className={cn(
          "min-h-screen transition-all lg:pl-60",
          hasGlobalTrack ? "pb-24" : "pb-10"
        )}
      >
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </div>
      </main>

      <GlobalAudioBar />
    </div>
  );
}
