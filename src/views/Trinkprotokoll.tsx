// Trinkprotokoll: Historien-Ansicht aller Einträge mit Bearbeiten/Löschen.
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { AddDrinkModal } from "../components/AddDrinkModal";
import { Icon } from "../components/Icon";
import { db } from "../db/db";
import { deleteDrinkEvent, isActive } from "../db/repository";
import { fmtEur, fmtMl, fmtTime } from "../lib/format";
import { groupByPeriod } from "../lib/stats";
import { CATEGORY_ICON, DrinkEvent } from "../types";

export function Trinkprotokoll() {
  const [modal, setModal] = useState<{ open: boolean; event: DrinkEvent | null }>({
    open: false,
    event: null
  });
  const events = (useLiveQuery(() => db.events.orderBy("time").toArray(), []) ?? []).filter(isActive);
  const periods = groupByPeriod(events);

  const df = new Intl.DateTimeFormat("de-DE", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric"
  });

  async function remove(e: DrinkEvent) {
    if (!confirm("Eintrag " + e.name + " loeschen?")) return;
    await deleteDrinkEvent(e);
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>Trinkprotokoll</h1>
          <p className="muted">{events.length} Einträge insgesamt</p>
        </div>
        <button className="btn primary" onClick={() => setModal({ open: true, event: null })}>
          <Icon name="plus" size={16} /> Getränk eintragen
        </button>
      </div>

      {periods.length === 0 && (
        <div className="empty-state card">
          <div className="empty-state-icon"><Icon name="drop" size={36} /></div>
          <h3>Noch keine Einträge</h3>
          <p className="muted">Protokolliere deinen ersten Trinkvorgang.</p>
          <button className="btn primary" onClick={() => setModal({ open: true, event: null })}>
            <Icon name="plus" size={16} /> Getränk eintragen
          </button>
        </div>
      )}

      {periods.map((p) => (
        <div key={p.label} className="period">
          <h2 className="period-title">{p.label}</h2>
          {p.days.map((d) => {
            const sumMl = d.items.reduce((a, e) => a + e.volume_ml, 0);
            const sumEur = d.items.reduce((a, e) => a + e.cost_eur, 0);
            return (
              <section className="card day-card" key={d.key}>
                <div className="card-head day-head">
                  <h3>{df.format(d.date)}</h3>
                  <span className="day-summary muted">
                    {d.items.length} Einträge · {fmtMl(sumMl)}
                    {sumEur > 0 ? " · " + fmtEur(sumEur) : ""}
                  </span>
                </div>
                <ul className="entry-list">
                  {d.items.map((e) => (
                    <li key={e.id}>
                      <span className="entry-icon" style={{ color: e.color, background: e.color + "1f" }}>
                        <Icon name={CATEGORY_ICON[e.category]} size={16} />
                      </span>
                      <span className="entry-name">
                        <strong>{e.name}</strong>
                        {e.note && <small className="muted"> · {e.note}</small>}
                      </span>
                      <span className="entry-vol">{fmtMl(e.volume_ml)}</span>
                      <span className="entry-cost muted">{e.cost_eur > 0 ? fmtEur(e.cost_eur) : ""}</span>
                      <span className="entry-time muted">{fmtTime(e.time)}</span>
                      <span className="row-actions">
                        <button className="icon-btn" onClick={() => setModal({ open: true, event: e })} aria-label="Bearbeiten">
                          <Icon name="edit" size={16} />
                        </button>
                        <button className="icon-btn danger" onClick={() => remove(e)} aria-label="Löschen">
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
        <AddDrinkModal
          event={modal.event ?? undefined}
          onClose={() => setModal({ open: false, event: null })}
        />
      )}
    </div>
  );
}
