// App-Shell v0.15.1: Navigation links (Desktop) bzw. unten (Smartphone).

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { Icon } from "./components/Icon";
import { ProgressBar } from "./components/Ui";
import { db, getSettings, repairLocalSyncState } from "./db/db";
import { isActive } from "./db/repository";
import { useCurrentUser } from "./lib/auth";
import { autoSyncNow, onSyncState, setSyncUser, SyncState } from "./lib/sync";
import { fmtMl } from "./lib/format";
import { statsForDay } from "./lib/stats";
import { Bruehprotokoll } from "./views/Bruehprotokoll";
import { Dashboard } from "./views/Dashboard";
import { Einstellungen } from "./views/Einstellungen";
import { Statistiken } from "./views/Statistiken";
import { Vorraete } from "./views/Vorraete";
import { Trinkprotokoll } from "./views/Trinkprotokoll";

type ViewKey = "dashboard" | "vorraete" | "protokoll" | "bruehen" | "statistik" | "einstellungen";

const APP_VERSION = "v0.15.1-hotfix-sync";

const SYNC_LABEL: Record<SyncState, string> = {
  idle: "",
  pending: "Sync ausstehend",
  syncing: "Synchronisiere ...",
  synced: "Synchronisiert",
  error: "Sync-Fehler"
};

const NAV: { key: ViewKey; label: string; icon: string }[] = [
  { key: "dashboard", label: "Dashboard", icon: "grid" },
  { key: "vorraete", label: "Vorräte", icon: "leaf" },
  { key: "protokoll", label: "Trinkprotokoll", icon: "list" },
  { key: "bruehen", label: "Brühprotokoll", icon: "teapot" },
  { key: "statistik", label: "Statistiken", icon: "chart" },
  { key: "einstellungen", label: "Einstellungen", icon: "gear" }
];

function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c7fb8" />
            <stop offset="100%" stopColor="#6fbf73" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.2 6.4 9.5a7 7 0 1 0 11.2 0L12 2.2z"
          fill="none"
          stroke="url(#lg)"
          strokeWidth="1.6"
        />
        <path d="M7.4 14.5c3-1.6 6.2-1.6 9.2 0a4.8 4.8 0 0 1-9.2 0z" fill="url(#lg)" opacity="0.85" />
      </svg>
      <span>
        <strong>liquids</strong>
        <small>TRACK. BREW. ENJOY.</small>
      </span>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<ViewKey>("dashboard");
  const [syncState, setSyncState] = useState<SyncState>("idle");

  useEffect(() => {
    getSettings();
    // stable-hotfix-sync: einmalige defensive Bereinigung alter QuickButton-
    // Sync-/Outbox-Reste beim App-Start (idempotent, blockiert nie).
    void repairLocalSyncState();
    return onSyncState((s) => setSyncState(s));
  }, []);

  const events = (useLiveQuery(() => db.events.toArray(), []) ?? []).filter(isActive);
  const user = useCurrentUser();

  useEffect(() => {
    setSyncUser(user.loggedIn ? user.userId : null);
    if (user.loggedIn) {
      const t = window.setTimeout(() => void autoSyncNow(), 1500);
      const onOnline = () => void autoSyncNow();
      window.addEventListener("online", onOnline);
      return () => {
        window.clearTimeout(t);
        window.removeEventListener("online", onOnline);
      };
    }
  }, [user.loggedIn, user.userId]);

  const settings = useLiveQuery(() => db.settings.get("main"), []);
  const ziel = settings?.tagesziel_ml ?? 2000;
  const today = statsForDay(events, new Date());

  useEffect(() => {
    const theme = settings?.theme ?? "dark";
    const html = document.documentElement;
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      const apply = () => html.setAttribute("data-theme", mq.matches ? "light" : "dark");
      apply();
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    } else {
      html.setAttribute("data-theme", theme);
    }
  }, [settings?.theme]);

  const goto = (v: string) => setView(v as ViewKey);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Logo />
        <nav>
          {NAV.map((n) => (
            <button
              key={n.key}
              className={"nav-item" + (view === n.key ? " nav-active" : "")}
              onClick={() => setView(n.key)}
            >
              <Icon name={n.icon} size={18} />
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-goal card">
          <div className="muted small-label">Tagesziel</div>
          <div className="goal-value">{fmtMl(ziel)}</div>
          <div className="muted">
            {fmtMl(today.volumeMl)} ({Math.round((today.volumeMl / ziel) * 100)} %)
          </div>
          <ProgressBar fraction={today.volumeMl / ziel} />
        </div>
      </aside>

      <main className="content">
        {view === "dashboard" && <Dashboard goto={goto} />}
        {view === "vorraete" && <Vorraete />}
        {view === "protokoll" && <Trinkprotokoll />}
        {view === "bruehen" && <Bruehprotokoll />}
        {view === "statistik" && <Statistiken />}
        {view === "einstellungen" && <Einstellungen />}
        <footer className="statusbar muted">
          Liquids Web {APP_VERSION} ·{" "}
          {user.loggedIn
            ? "Cloud: " + user.email
            : user.localName
              ? "Lokal: " + user.localName
              : "Lokaler Modus"}
          {user.loggedIn && SYNC_LABEL[syncState] ? " · " + SYNC_LABEL[syncState] : ""}
          {" "}· {today.drinkCount} Getränke · {fmtMl(today.volumeMl)} heute
        </footer>
      </main>

      <nav className="pill-nav">
        <div className="pill-nav-inner">
          {NAV.map((n) => (
            <button
              key={n.key}
              className={"pill-item" + (view === n.key ? " pill-active" : "")}
              onClick={() => setView(n.key)}
              aria-label={n.label}
            >
              <Icon name={n.icon} size={20} />
              <span>{n.label.replace("Trinkprotokoll", "Trinken").replace("Brühprotokoll", "Brühen").replace("Statistiken", "Statistik")}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
