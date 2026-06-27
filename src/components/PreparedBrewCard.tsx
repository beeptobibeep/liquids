// PreparedBrewCard v0.15.0
// Kachel für eine vorbereitete Brühung im Dashboard.
// Zeigt Name, Mengen, Datum, Aktionen (Übernehmen / Verwerfen / Abbrechen).
// Idempotenz: Buttons werden während Speicherung deaktiviert.

import { useState } from "react";
import { useCurrentUser } from "../lib/auth";
import {
  cancelPreparedBrew,
  finalizePreparedBrewAsDiscarded,
  finalizePreparedBrewAsBrewed
} from "../db/repository";
import { fmtMl } from "../lib/format";
import { PreparedBrew } from "../types";
import { Icon } from "./Icon";

function pad(n: number) { return String(n).padStart(2, "0"); }

function nowLocalNaive(): string {
  const d = new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

function formatDate(dateStr: string, timeStr?: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const label = parts[2] + "." + parts[1] + "." + parts[0];
  return timeStr ? label + " · " + timeStr + " Uhr" : label;
}

interface Props {
  brew: PreparedBrew;
  /** Zeige Archiv-Hinweis wenn Item nicht mehr im Vorrat */
  itemMissing?: boolean;
}

export function PreparedBrewCard(props: Props) {
  const { brew, itemMissing } = props;
  const { userId } = useCurrentUser();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function handleBrewNow() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const res = await finalizePreparedBrewAsBrewed(brew.id, userId, nowLocalNaive());
    setResult(res);
    if (!res.ok) setBusy(false);
    // Bei Erfolg bleibt busy=true → Karte verschwindet durch LiveQuery
  }

  async function handleDiscard() {
    if (busy) return;
    if (!confirm("Bruhung " + brew.name_snapshot + " verwerfen?")) return;
    setBusy(true);
    setResult(null);
    const res = await finalizePreparedBrewAsDiscarded(brew.id, userId);
    setResult(res);
    if (!res.ok) setBusy(false);
  }

  async function handleCancel() {
    if (busy) return;
    if (!confirm("Bruhung " + brew.name_snapshot + " abbrechen?")) return;
    setBusy(true);
    setResult(null);
    const res = await cancelPreparedBrew(brew.id, userId);
    setResult(res);
    if (!res.ok) setBusy(false);
  }

  return (
    <div className="card prepared-brew-card">
      <div className="prepared-brew-header">
        <span
          className="entry-icon"
          style={{ color: brew.color_snapshot, background: brew.color_snapshot + "1f" }}
        >
          <Icon name="teapot" size={16} />
        </span>
        <span className="prepared-brew-name">
          <strong>{brew.name_snapshot}</strong>
          {itemMissing && (
            <small className="muted" style={{ marginLeft: 6 }}>· nicht mehr im Vorrat</small>
          )}
        </span>
        <span className="prepared-brew-date muted">
          {formatDate(brew.planned_for_date, brew.planned_for_time)}
        </span>
      </div>

      <div className="prepared-brew-meta muted">
        {brew.tea_amount_g} g · {fmtMl(brew.volume_ml)}
        {brew.note ? " · " + brew.note : ""}
      </div>

      {result && !result.ok && (
        <div className="form-error">{result.message}</div>
      )}

      <div className="prepared-brew-actions">
        <button
          className="btn primary"
          onClick={handleBrewNow}
          disabled={busy}
        >
          <Icon name="teapot" size={14} /> Jetzt brühen
        </button>
        <button
          className="btn ghost"
          onClick={handleDiscard}
          disabled={busy}
        >
          Verwerfen
        </button>
        <button
          className="btn ghost"
          onClick={handleCancel}
          disabled={busy}
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}
