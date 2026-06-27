// AddPreparedBrewModal v0.15.0 — Brühung vorbereiten.
// Erzeugt einen PreparedBrew mit status = "prepared".
// Kein Bestandsabzug, kein brew_event bei diesem Schritt.

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { useCurrentUser } from "../lib/auth";
import { db, makeId, nowIso } from "../db/db";
import { createPreparedBrew, isActive } from "../db/repository";
import { InventoryItem, PreparedBrew } from "../types";
import { Modal } from "./Ui";

function tomorrowDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function todayDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function nowLocalNaive(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

export function AddPreparedBrewModal(props: { onClose: () => void }) {
  const { userId } = useCurrentUser();

  const looseTeasInv = (
    useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []
  ).filter((i): i is InventoryItem => i.kind === "loose_tea" && isActive(i));

  const [teaId, setTeaId] = useState("");
  const [volumeStr, setVolumeStr] = useState("1000");
  const [teaGStr, setTeaGStr] = useState("12");
  const [plannedDate, setPlannedDate] = useState(tomorrowDate());
  const [plannedTime, setPlannedTime] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const tea = looseTeasInv.find((t) => t.id === teaId) ?? null;

  function parseNum(s: string): number {
    return parseFloat(s.replace(",", ".")) || 0;
  }

  function recalcFor(volStr: string, id = teaId) {
    const t = looseTeasInv.find((x) => x.id === id);
    if (!t) return;
    const vol = parseNum(volStr);
    const gpl = t.gramm_pro_liter ?? 12;
    const g = Math.round(gpl * (vol / 1000) * 10) / 10;
    setTeaGStr(String(g));
  }

  function pickTea(id: string) {
    setTeaId(id);
    const t = looseTeasInv.find((x) => x.id === id);
    if (t) {
      const vol = t.tassengroesse_ml ?? 1000;
      setVolumeStr(String(vol));
      recalcFor(String(vol), id);
    }
  }

  async function save() {
    if (!tea) {
      setError("Bitte einen losen Tee auswählen.");
      return;
    }
    const vol = parseNum(volumeStr);
    const g = parseNum(teaGStr);
    if (vol <= 0 || g <= 0) {
      setError("Bitte gültige Mengen angeben.");
      return;
    }
    if (!plannedDate || plannedDate < todayDate()) {
      setError("Datum muss heute oder in der Zukunft liegen.");
      return;
    }

    setSaving(true);
    setError("");

    const pb: PreparedBrew = {
      id: makeId("PB"),
      inventory_item_id: tea.id,
      name_snapshot: tea.name,
      kind_snapshot: tea.kind,
      color_snapshot: tea.color,
      tea_amount_g: g,
      volume_ml: vol,
      prepared_at: nowLocalNaive(),
      planned_for_date: plannedDate,
      planned_for_time: plannedTime || undefined,
      status: "prepared",
      note: note.trim() || undefined
    };

    try {
      await createPreparedBrew(pb, userId);
      props.onClose();
    } catch (e) {
      setError("Fehler: " + (e instanceof Error ? e.message : String(e)));
      setSaving(false);
    }
  }

  return (
    <Modal title="Brühung vorbereiten" onClose={props.onClose}>
      <p className="muted" style={{ fontSize: "0.85rem", marginBottom: 8 }}>
        Plane eine Brühung für später. Sie wird erst zum Protokoll und Tagesvolumen gezählt, wenn du sie überträgst.
      </p>

      <label className="field">
        <span>Tee (lose)</span>
        <select value={teaId} onChange={(e) => pickTea(e.target.value)}>
          <option value="">– auswählen –</option>
          {looseTeasInv.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        {looseTeasInv.length === 0 && (
          <small className="muted">Noch kein loser Tee im Vorrat. Bitte zuerst unter „Vorräte" anlegen.</small>
        )}
      </label>

      <div className="field-row">
        <label className="field">
          <span>Wassermenge (ml)</span>
          <input
            type="text"
            inputMode="decimal"
            value={volumeStr}
            onChange={(e) => { setVolumeStr(e.target.value); recalcFor(e.target.value); }}
          />
        </label>
        <label className="field">
          <span>Teemenge (g)</span>
          <input
            type="text"
            inputMode="decimal"
            value={teaGStr}
            onChange={(e) => setTeaGStr(e.target.value)}
          />
        </label>
      </div>

      <div className="field-row">
        <label className="field">
          <span>Geplant für (Datum)</span>
          <input
            type="date"
            value={plannedDate}
            min={todayDate()}
            onChange={(e) => setPlannedDate(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Uhrzeit (optional)</span>
          <input
            type="time"
            value={plannedTime}
            onChange={(e) => setPlannedTime(e.target.value)}
          />
        </label>
      </div>

      <label className="field">
        <span>Notiz (optional)</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="z.B. Teekanne vorbereiten, Aufguss-Nr. …"
        />
      </label>

      {error && <div className="form-error">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose} disabled={saving}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern …" : "Brühung planen"}
        </button>
      </div>
    </Modal>
  );
}
