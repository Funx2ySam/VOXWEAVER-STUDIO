import { NavLink, Outlet } from "react-router-dom";
import { useI18n } from "../i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { PendingAudioGuard } from "./PendingAudioGuard";

const navKeys = [
  { to: "/", key: "nav.workspace" },
  { to: "/batch", key: "nav.batch" },
  { to: "/studio", key: "nav.studio" },
  { to: "/voices", key: "nav.voices" },
  { to: "/history", key: "nav.history" },
  { to: "/settings", key: "nav.settings" },
] as const;

export function Layout() {
  const { t } = useI18n();

  return (
    <div className="app-shell">
      <PendingAudioGuard />
      <aside className="sidebar">
        <h1>{t("app.title")}</h1>
        <nav>
          {navKeys.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
              end={link.to === "/"}
            >
              {t(link.key)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="main">
        <header className="main-header">
          <LanguageSwitcher />
        </header>
        <Outlet />
      </main>
    </div>
  );
}