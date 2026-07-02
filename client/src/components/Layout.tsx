import { NavLink, Outlet } from "react-router-dom";

const links = [
  { to: "/", label: "Workspace" },
  { to: "/batch", label: "Batch" },
  { to: "/studio", label: "Studio" },
  { to: "/voices", label: "Voices" },
  { to: "/history", label: "History" },
  { to: "/settings", label: "Settings" },
  { to: "/timestamp", label: "Timestamp (stub)" },
  { to: "/live", label: "Live (stub)" },
];

export function Layout() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <h1>VoxWeaver Studio</h1>
        <nav>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
              end={link.to === "/"}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}