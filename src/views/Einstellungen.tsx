// Einstellungen v0.15.0 — Tagesziel, Darstellung, Backups, Cloud-Konto.
// Shortcuts: gerätelokal, kein Cloud-Sync, kein notifyChange beim Sortieren.

import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState } from "react";
import { db, getSettings, nowIso } from "../db/db";
import { isActive } from "../db/repository";
import { Icon } from "../components/Icon";
import { InventoryItem, QuickButton } from "../types";
import {
  downloadText,
  exportBackup,
  exportEvents,
  importJsonFile
} from "../db/importExport";
import { getLocalName, setLocalName, signIn, signOut, signUp, useCurrentUser } from "../lib/auth";
import { notifyChange, syncNow } from "../lib/sync";
import { ShortcutModal } from "../components/ShortcutModal";
import { COFFEE_SUB_LABEL } from "../types";

export function Einstellungen() {
  const settings = useLiveQuery(() => db.settings.get("main"), []);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string>("");
  const [zielStr, setZielStr] = useState<string>("");

  const zielVal = settings?.tagesziel_ml ?? 2000;
  const displayZiel = zielStr !== "" ? zielStr : String(zielVal);

  async function setZiel(raw: string) {
    setZielStr(raw);
    const v = parseInt(raw.replace(",", "."), 10);
    if (!isNaN(v) && v >= 100) {
      const cur = await getSettings();
      await db.settings.put({ ...cur, tagesziel_ml: v, updated_at: nowIso(), sync_status: "dirty" });
      notifyChange();
    }
  }

  async function onImport(files: FileList | null) {
    if (!files || files.length === 0) return;
    const parts: string[] = [];
    for (const f of Array.from(files)) {
      const res = await importJsonFile(f);
      parts.push(f.name + ": " + res.message);
    }
    setMessage(parts.join(" — "));
    if (fileRef.current) fileRef.current.value = "";
  }

  async function clearAll() {
    if (!confirm("Wirklich ALLE lokalen Daten löschen? Ein Export vorher ist empfohlen.")) return;
    if (!confirm("Letzte Sicherheitsfrage: Daten unwiderruflich aus diesem Browser entfernen?")) return;
    await Promise.all([
      db.events.clear(),
      db.brews.clear(),
      db.looseTeas.clear(),
      db.bagTeas.clear(),
      db.inventory.clear(),
      db.quickButtons.clear(),
      db.preparedBrews.clear(),
      db.settings.clear()
    ]);
    setMessage("Alle Daten gelöscht (Einträge, Brühungen, Artikel, Shortcuts, Geplante Brühungen, Einstellungen).");
  }

  async function setTheme(t: "dark" | "light" | "system") {
    const cur = await getSettings();
    await db.settings.put({ ...cur, theme: t, updated_at: nowIso(), sync_status: "dirty" });
    notifyChange();
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>Einstellungen</h1>
          <p className="muted">Ziele, Darstellung, Backups und Cloud</p>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>Tagesziel</h2>
        </div>
        <label className="field narrow">
          <span>Trinkziel pro Tag (ml)</span>
          <input
            type="text"
            inputMode="numeric"
            value={displayZiel}
            onChange={(e) => setZiel(e.target.value)}
          />
        </label>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Darstellung</h2>
        </div>
        <div className="field">
          <span>Erscheinungsbild</span>
          <div className="seg-row">
            {(["dark", "light", "system"] as const).map((t) => (
              <button
                key={t}
                className={"seg" + ((settings?.theme ?? "dark") === t ? " seg-active" : "")}
                onClick={() => setTheme(t)}
              >
                {t === "dark" ? "Dunkel" : t === "light" ? "Hell" : "System"}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: "0.82rem", marginTop: 4 }}>
            {(settings?.theme ?? "dark") === "system"
              ? "Folgt der Systemeinstellung deines Geräts."
              : ""}
          </p>
        </div>
      </section>

      <ShortcutSection />

      <CloudSection />

      <section className="card">
        <div className="card-head">
          <h2>Daten importieren</h2>
        </div>
        <p className="muted">
          Unterstützt: <code>liquids_events_v1.json</code> und <code>liquids_data.json</code> aus
          der Desktop-Version sowie Backups dieser Web-App. Mehrfachauswahl möglich.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          multiple
          onChange={(e) => onImport(e.target.files)}
        />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Daten exportieren</h2>
        </div>
        <div className="btn-row">
          <button
            className="btn primary"
            onClick={async () => downloadText("liquids_events_v1.json", await exportEvents())}
          >
            Einträge exportieren (Desktop-Format)
          </button>
          <button
            className="btn ghost"
            onClick={async () => downloadText("liquids_web_backup_v3.json", await exportBackup())}
          >
            Komplett-Backup exportieren
          </button>
        </div>
        <p className="muted">
          Die Daten liegen lokal in diesem Browser (IndexedDB). Regelmäßige Backups sind
          weiterhin sinnvoll.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Zurücksetzen</h2>
        </div>
        <p className="muted">
          Entfernt Einträge, Brühungen, Tee-Stammdaten und Einstellungen
          unwiderruflich aus diesem Browser.
        </p>
        <button className="btn danger" onClick={clearAll}>
          Alle lokalen Daten löschen
        </button>
      </section>

      {message && <div className="card notice">{message}</div>}
    </div>
  );
}

function CloudSection() {
  const user = useCurrentUser();
  const [name, setName] = useState(getLocalName());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);

  function saveName() {
    setLocalName(name);
    setInfo({ kind: "ok", text: name.trim() ? "Name gespeichert." : "Name entfernt." });
  }

  async function doLogin() {
    setBusy(true);
    const err = await signIn(email, password);
    setInfo(err ? { kind: "err", text: err } : { kind: "ok", text: "Angemeldet." });
    setBusy(false);
  }

  async function doRegister() {
    setBusy(true);
    const err = await signUp(email, password);
    setInfo(
      err
        ? { kind: "err", text: err }
        : { kind: "ok", text: "Konto erstellt. Du kannst dich jetzt anmelden." }
    );
    setBusy(false);
  }

  async function doSync() {
    setSyncing(true);
    setInfo({ kind: "info", text: "Synchronisiere ..." });
    const res = await syncNow(user.userId);
    let text = res.message;
    if (res.warnings && res.warnings.length > 0) {
      text += "\nWarnungen: " + res.warnings.join("; ");
    }
    setInfo({ kind: res.ok ? "ok" : "err", text });
    setSyncing(false);
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Anzeigename</h2>
        </div>
        <p className="muted">
          Nur ein lokaler Name für dieses Gerät. Kein Login, keine Cloud nötig.
        </p>
        <div className="field-row" style={{ alignItems: "end" }}>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              autoComplete="nickname"
              placeholder="z.B. Tobi"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="field">
            <span>&nbsp;</span>
            <button className="btn ghost" onClick={saveName}>Speichern</button>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Cloud-Konto</h2>
        </div>

        {!user.supabaseEnabled && (
          <p className="muted">
            Kein Cloud-Backend konfiguriert. Die App läuft vollständig lokal –
            alle Daten bleiben in diesem Browser. (Aktivierung über <code>.env</code> beim Build.)
          </p>
        )}

        {user.supabaseEnabled && user.loggedIn && (
          <>
            <p>Angemeldet als <strong>{user.email}</strong></p>
            <p className="muted">
              Sync läuft automatisch (kurz nach jeder Änderung, beim Start und bei
              zurückkehrender Verbindung). Shortcuts sind gerätelokal und werden nicht synchronisiert.
            </p>
            <div className="btn-row">
              <button className="btn primary" disabled={syncing} onClick={doSync}>
                {syncing ? "Synchronisiere ..." : "Jetzt synchronisieren"}
              </button>
              <button className="btn ghost" disabled={syncing} onClick={() => signOut()}>
                Abmelden
              </button>
            </div>
          </>
        )}

        {user.supabaseEnabled && !user.loggedIn && (
          <>
            <p className="muted">
              Für die Cloud-Synchronisation ist eine echte E-Mail-Adresse nötig.
            </p>
            <label className="field">
              <span>E-Mail</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="name@beispiel.de"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Passwort (mind. 6 Zeichen)</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="btn-row">
              <button className="btn primary" disabled={busy || !email || !password} onClick={doLogin}>
                Anmelden
              </button>
              <button className="btn ghost" disabled={busy || !email || !password} onClick={doRegister}>
                Cloud-Konto erstellen
              </button>
            </div>
          </>
        )}

        {info && <div className={"banner banner-" + info.kind} style={{ whiteSpace: "pre-line" }}>{info.text}</div>}
      </section>
    </>
  );
}

// Shortcuts verwalten — gerätelokal, kein Sync
function ShortcutSection() {
  const buttons = useLiveQuery(() => db.quickButtons.orderBy("position").toArray(), []) ?? [];
  // Inventory-only: Tee-Namen aus inventory holen
  const allInventory = (useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []).filter(isActive);
  const looseTeasInv = allInventory.filter((i): i is InventoryItem => i.kind === "loose_tea");
  const bagTeasInv = allInventory.filter((i): i is InventoryItem => i.kind === "bag_tea");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QuickButton | undefined>(undefined);

  function labelOf(qb: QuickButton): string {
    if (qb.custom_label) return qb.custom_label;
    if (qb.source_type === "sonstiges") return qb.sonstiges_name || "Sonstiges";
    if (qb.source_type === "tea" && qb.item_id) {
      // Aus inventory suchen
      const t =
        looseTeasInv.find((x) => x.id === qb.item_id) ??
        bagTeasInv.find((x) => x.id === qb.item_id);
      return t ? t.name : "(Tee nicht im Vorrat)";
    }
    if (qb.category === "kaffee") {
      const sub = qb.coffee_sub ? " · " + COFFEE_SUB_LABEL[qb.coffee_sub] : "";
      return "Kaffee" + sub;
    }
    return "Wasser";
  }

  function subOf(qb: QuickButton): string {
    if (qb.volume_ml && qb.volume_ml > 0) return qb.volume_ml + " ml";
    return "";
  }

  function openNew() {
    setEditing(undefined);
    setModalOpen(true);
  }

  function openEdit(qb: QuickButton) {
    setEditing(qb);
    setModalOpen(true);
  }

  async function move(qb: QuickButton, dir: -1 | 1) {
    const sorted = [...buttons];
    const i = sorted.findIndex((b) => b.id === qb.id);
    const j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    // Nur lokal — kein notifyChange (QuickButtons werden nicht synchronisiert)
    await db.quickButtons.update(sorted[i].id, { position: sorted[j].position, updated_at: nowIso() });
    await db.quickButtons.update(sorted[j].id, { position: sorted[i].position, updated_at: nowIso() });
  }

  async function toggleArchive(qb: QuickButton) {
    await db.quickButtons.update(qb.id, {
      state: qb.state === "active" ? "archived" : "active",
      updated_at: nowIso()
    });
  }

  async function removeQb(qb: QuickButton) {
    if (!confirm("Shortcut \"" + labelOf(qb) + "\" endgültig löschen?")) return;
    await db.quickButtons.delete(qb.id);
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Shortcuts</h2>
          <button className="btn primary" style={{ padding: "7px 13px", fontSize: "0.88rem" }} onClick={openNew}>
            <Icon name="plus" size={15} /> Neuer Shortcut
          </button>
        </div>
        <p className="muted">
          One-Tap-Kacheln oben im Dashboard. Gilt nur für dieses Gerät –
          Handy und PC können unterschiedlich belegt sein. Shortcuts werden nicht in die Cloud synchronisiert.
        </p>

        {buttons.length === 0 && <p className="empty">Noch keine Shortcuts angelegt.</p>}

        <ul className="entry-list">
          {buttons.map((qb) => (
            <li key={qb.id} style={qb.state === "archived" ? { opacity: 0.5 } : undefined}>
              <span className="entry-name">
                {labelOf(qb)}
                <small className="muted">
                  {subOf(qb) ? " · " + subOf(qb) : ""}{qb.state === "archived" ? " · archiviert" : ""}
                </small>
              </span>
              <span className="row-actions">
                <button className="icon-btn" onClick={() => move(qb, -1)} aria-label="Nach oben">
                  <Icon name="chevron-left" size={14} className="rot90" />
                </button>
                <button className="icon-btn" onClick={() => move(qb, 1)} aria-label="Nach unten">
                  <Icon name="chevron-right" size={14} className="rot90" />
                </button>
                <button className="icon-btn" onClick={() => openEdit(qb)} aria-label="Bearbeiten">
                  <Icon name="edit" size={15} />
                </button>
                <button className="icon-btn" onClick={() => toggleArchive(qb)} aria-label="Archivieren/Aktivieren">
                  <Icon name="bag" size={15} />
                </button>
                <button className="icon-btn danger" onClick={() => removeQb(qb)} aria-label="Löschen">
                  <Icon name="trash" size={15} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {modalOpen && (
        <ShortcutModal
          editing={editing}
          onClose={() => { setModalOpen(false); setEditing(undefined); }}
        />
      )}
    </>
  );
}
