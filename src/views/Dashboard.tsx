// Dashboard v0.15.0 — Tagesübersicht mit vorbereiteten Brühungen.

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../db/db";
import { isActive } from "../db/repository";
import { fmtDateShort, fmtEur, fmtMl, fmtTime, greeting } from "../lib/format";
import { hourlyVolumes, isSameDay, statsForDay } from "../lib/stats";
import { CATEGORY_ICON, DrinkCategory } from "../types";
import { AddBrewModal } from "../components/AddBrewModal";
import { AddDrinkModal } from "../components/AddDrinkModal";
import { AddPreparedBrewModal } from "../components/AddPreparedBrewModal";
import { PreparedBrewCard } from "../components/PreparedBrewCard";
import { Icon } from "../components/Icon";
import { QuickButtons } from "../components/QuickButtons";
import { BarChart, ProgressBar, StatCard } from "../components/Ui";

export function Dashboard(props: { goto: (v: string) => void }) {
  const [day, setDay] = useState(() => new Date());
  const [addOpen, setAddOpen] = useState(false);
  const [brewOpen, setBrewOpen] = useState(false);
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [addCat, setAddCat] = useState<DrinkCategory>("wasser");

  const events = (useLiveQuery(() => db.events.orderBy("time").toArray(), []) ?? []).filter(isActive);
  const brews = (useLiveQuery(() => db.brews.toArray(), []) ?? []).filter(isActive);
  const settings = useLiveQuery(() => db.settings.get("main"), []);

  // Vorbereitete Brühungen (nur "prepared" Status anzeigen)
  const allInventory = useLiveQuery(() => db.inventory.toArray(), []) ?? [];
  const preparedBrews = (useLiveQuery(() => db.preparedBrews.toArray(), []) ?? [])
    .filter((pb) => pb.status === "prepared" && !pb.deleted_at)
    .sort((a, b) => a.planned_for_date.localeCompare(b.planned_for_date));

  const ziel = settings?.tagesziel_ml ?? 2000;

  const s = statsForDay(events, day);
  const brewsToday = brews.filter((b) => isSameDay(b.time, day)).length;
  const hours = hourlyVolumes(events, day);
  const todays = events
    .filter((e) => isSameDay(e.time, day))
    .sort((a, b) => (a.time < b.time ? 1 : -1))
    .slice(0, 6);
  const frac = s.volumeMl / ziel;
  const isToday = isSameDay(new Date().toISOString().slice(0, 19), day);

  function shiftDay(delta: number) {
    const d = new Date(day);
    d.setDate(d.getDate() + delta);
    setDay(d);
  }

  function quickAdd(cat: DrinkCategory) {
    setAddCat(cat);
    setAddOpen(true);
  }

  const hourBars = hours.map((v, h) => ({
    label: String(h).padStart(2, "0"),
    value: Math.round(v)
  }));

  const invIds = new Set(allInventory.map((i) => i.id));

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>{greeting()}</h1>
          <p className="muted">Schön, dass du deine Flüssigkeiten im Blick behältst.</p>
        </div>
        <div className="day-switch">
          <button className="icon-btn" onClick={() => shiftDay(-1)} aria-label="Vortag">
            <Icon name="chevron-left" size={18} />
          </button>
          <span>{fmtDateShort(day)}</span>
          <button
            className="icon-btn"
            onClick={() => shiftDay(1)}
            aria-label="Folgetag"
            disabled={isToday}
          >
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      </div>

      <h2 className="section-title">Shortcuts</h2>
      <QuickButtons />

      <div className="action-grid">
        <button className="card action" onClick={() => quickAdd("wasser")}>
          <span className="stat-icon" style={{ color: "var(--tint-blue)", background: "var(--tint-blue-bg)" }}>
            <Icon name="drop" size={20} />
          </span>
          <span>
            <strong>Getränk eintragen</strong>
            <small className="muted">Neuen Trink-Eintrag hinzufügen</small>
          </span>
        </button>
        <button className="card action" onClick={() => setBrewOpen(true)}>
          <span className="stat-icon" style={{ color: "var(--tint-purple)", background: "var(--tint-purple-bg)" }}>
            <Icon name="teapot" size={20} />
          </span>
          <span>
            <strong>Brühung eintragen</strong>
            <small className="muted">Tee-Brühung protokollieren</small>
          </span>
        </button>
        <button className="card action" onClick={() => setPrepareOpen(true)}>
          <span className="stat-icon" style={{ color: "var(--accent)", background: "var(--accent-bg)" }}>
            <Icon name="teapot" size={20} />
          </span>
          <span>
            <strong>Brühung vorbereiten</strong>
            <small className="muted">Für später einplanen</small>
          </span>
        </button>
        <button className="card action" onClick={() => props.goto("vorraete")}>
          <span className="stat-icon" style={{ color: "var(--accent)", background: "var(--accent-bg)" }}>
            <Icon name="leaf" size={20} />
          </span>
          <span>
            <strong>Vorräte</strong>
            <small className="muted">Tees & Getränke verwalten</small>
          </span>
        </button>
        <button className="card action" onClick={() => props.goto("statistik")}>
          <span className="stat-icon" style={{ color: "var(--tint-gold)", background: "var(--tint-gold-bg)" }}>
            <Icon name="chart" size={20} />
          </span>
          <span>
            <strong>Statistiken</strong>
            <small className="muted">Verlauf und Auswertungen</small>
          </span>
        </button>
      </div>

      {/* Vorbereitete Brühungen */}
      {preparedBrews.length > 0 && (
        <>
          <h2 className="section-title">Vorbereitete Brühungen</h2>
          {preparedBrews.map((pb) => (
            <PreparedBrewCard
              key={pb.id}
              brew={pb}
              itemMissing={pb.inventory_item_id !== null && !invIds.has(pb.inventory_item_id ?? "")}
            />
          ))}
        </>
      )}

      <div className="stat-grid">
        <StatCard
          icon="drop"
          iconTint="var(--tint-blue)"
          label="Heute getrunken"
          value={fmtMl(s.volumeMl)}
          sub={
            <>
              {Math.round(frac * 100)} % deines Ziels
              <ProgressBar fraction={frac} tint="var(--tint-blue)" />
            </>
          }
        />
        <StatCard
          icon="cup"
          iconTint="var(--accent)"
          label="Getränke"
          value={String(s.drinkCount)}
          sub="Einträge heute"
        />
        <StatCard
          icon="teapot"
          iconTint="var(--tint-purple)"
          label="Brühungen"
          value={String(brewsToday)}
          sub="Brühungen heute"
        />
        <StatCard
          icon="euro"
          iconTint="var(--tint-gold)"
          label="Kosten heute"
          value={fmtEur(s.costEur)}
          sub="Getränke & Tee"
        />
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head">
            <h2>Getränke heute (ml)</h2>
          </div>
          <BarChart bars={hourBars} labelEvery={4} unit="ml" />
          <div className="chart-footer">
            <div>
              <strong>{fmtMl(s.volumeMl)}</strong>
              <span className="muted">Gesamt</span>
            </div>
            <div>
              <strong>{s.drinkCount ? fmtMl(s.volumeMl / s.drinkCount) : "–"}</strong>
              <span className="muted">Ø pro Eintrag</span>
            </div>
            <div>
              <strong>{s.lastEntryTime ? fmtTime(s.lastEntryTime) : "–"}</strong>
              <span className="muted">Letzter Eintrag</span>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Letzte Einträge</h2>
          </div>
          {todays.length === 0 ? (
            <p className="empty">Noch keine Einträge an diesem Tag. Lege mit „Getränk eintragen" los.</p>
          ) : (
            <ul className="entry-list">
              {todays.map((e) => (
                <li key={e.id}>
                  <span className="entry-icon" style={{ color: e.color, background: e.color + "1f" }}>
                    <Icon name={CATEGORY_ICON[e.category]} size={16} />
                  </span>
                  <span className="entry-name">{e.name}</span>
                  <span className="entry-vol">{fmtMl(e.volume_ml)}</span>
                  <span className="entry-time muted">{fmtTime(e.time)}</span>
                </li>
              ))}
            </ul>
          )}
          <button className="btn ghost wide" onClick={() => props.goto("protokoll")}>
            Zum Trinkprotokoll →
          </button>
        </section>
      </div>

      {addOpen && <AddDrinkModal initialCategory={addCat} onClose={() => setAddOpen(false)} />}
      {brewOpen && <AddBrewModal onClose={() => setBrewOpen(false)} />}
      {prepareOpen && <AddPreparedBrewModal onClose={() => setPrepareOpen(false)} />}
    </div>
  );
}
