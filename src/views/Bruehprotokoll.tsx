// Brühprotokoll v0.15.0 — historische Brühungen aus brew_events.
// Tee-Namen kommen aus dem gespeicherten brew_event.name (Snapshot).
// Kein Zugriff auf looseTeas für Namensauflösung.
// Neuer Button: "Brühung vorbereiten" neben "Brühung eintragen".

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { AddBrewModal } from "../components/AddBrewModal";
import { AddPreparedBrewModal } from "../components/AddPreparedBrewModal";
import { Icon } from "../components/Icon";
import { db } from "../db/db";
import { deleteBrew, isActive } from "../db/repository";
import { fmtEur, fmtMl, fmtTime } from "../lib/format";
import { groupByPeriod } from "../lib/stats";
import { Brew } from "../types";

export function Bruehprotokoll() {
  const [modal, setModal] = useState<{ open: boolean; brew: Brew | null }>({
    open: false,
    brew: null
  });
  const [prepareOpen, setPrepareOpen] = useState(false);

  const brews = (useLiveQuery(() => db.brews.toArray(), []) ?? []).filter(isActive);
  const periods = groupByPeriod(brews);

  const df = new Intl.DateTimeFormat("de-DE", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric"
  });

  async function remove(b: Brew) {
    if (!confirm("Bruhung " + b.name + " loeschen?")) return;
    await deleteBrew(b);
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>Brühprotokoll</h1>
          <p className="muted">{brews.length} Brühungen insgesamt</p>
        </div>
        <div className="btn-row">
          <button className="btn ghost" onClick={() => setPrepareOpen(true)}>
            <Icon name="teapot" size={16} /> Brühung vorbereiten
          </button>
          <button className="btn primary" onClick={() => setModal({ open: true, brew: null })}>
            <Icon name="plus" size={16} /> Brühung eintragen
          </button>
        </div>
      </div>

      {periods.length === 0 && (
        <div className="empty-state card">
          <div className="empty-state-icon"><Icon name="teapot" size={36} /></div>
          <h3>Noch keine Brühungen</h3>
          <p className="muted">Protokolliere deine erste Teebrühung mit Zeit, Menge und Ziehzeit.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setPrepareOpen(true)}>
              <Icon name="teapot" size={16} /> Brühung vorbereiten
            </button>
            <button className="btn primary" onClick={() => setModal({ open: true, brew: null })}>
              <Icon name="plus" size={16} /> Brühung eintragen
            </button>
          </div>
        </div>
      )}

      {periods.map((p) => (
        <div key={p.label} className="period">
          <h2 className="period-title">{p.label}</h2>
          {p.days.map((d) => {
            const sumG = Math.round(d.items.reduce((a, b) => a + b.tea_amount_g, 0) * 10) / 10;
            const sumEur = d.items.reduce((a, b) => a + b.cost_eur, 0);
            return (
              <section className="card day-card" key={d.key}>
                <div className="card-head day-head">
                  <h3>{df.format(d.date)}</h3>
                  <span className="day-summary muted">
                    {d.items.length} {d.items.length === 1 ? "Brühung" : "Brühungen"} · {sumG} g Tee
                    {sumEur > 0 ? " · " + fmtEur(sumEur) : ""}
                  </span>
                </div>
                <ul className="entry-list">
                  {d.items.map((b) => (
                    <li key={b.id}>
                      <span className="entry-icon" style={{ color: b.color, background: b.color + "1f" }}>
                        <Icon name="teapot" size={16} />
                      </span>
                      <span className="entry-name">
                        {/* Name kommt aus gespeichertem Snapshot — kein looseTeas-Lookup */}
                        <strong>{b.name}</strong>
                        <small className="muted brew-details">
                          {b.tea_amount_g} g · {b.water_temp_c} °C · {b.steep_time}
                          {b.note ? " · " + b.note : ""}
                        </small>
                      </span>
                      <span className="entry-vol">{fmtMl(b.volume_ml)}</span>
                      <span className="entry-cost muted">{b.cost_eur > 0 ? fmtEur(b.cost_eur) : ""}</span>
                      <span className="entry-time muted">{fmtTime(b.time)}</span>
                      <span className="row-actions">
                        <button className="icon-btn" onClick={() => setModal({ open: true, brew: b })} aria-label="Bearbeiten">
                          <Icon name="edit" size={16} />
                        </button>
                        <button className="icon-btn danger" onClick={() => remove(b)} aria-label="Löschen">
                          <Icon name="trash" size={16} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ))}

      {modal.open && (
        <AddBrewModal brew={modal.brew ?? undefined} onClose={() => setModal({ open: false, brew: null })} />
      )}
      {prepareOpen && (
        <AddPreparedBrewModal onClose={() => setPrepareOpen(false)} />
      )}
    </div>
  );
}
