// AddBrewModal v0.15.0 — Brühung anlegen oder bearbeiten.
// Tee-Auswahl kommt ausschließlich aus inventory (kind === "loose_tea").
// track_stock-Guard liegt in repository/db — UI muss nichts extra tun.

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { useCurrentUser } from "../lib/auth";
import { db, makeId } from "../db/db";
import { createBrew, isActive, updateBrew } from "../db/repository";
import { toLocalInputValue } from "../lib/format";
import { Brew, InventoryItem } from "../types";
import { Modal } from "./Ui";

function secondsToMmss(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

function mmssToSeconds(mmss: string): number {
  const parts = mmss.split(":");
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10) || 0;
    const s = parseInt(parts[1], 10) || 0;
    return m * 60 + s;
  }
  return parseInt(mmss, 10) || 0;
}

export function AddBrewModal(props: { onClose: () => void; brew?: Brew }) {
  const editing = props.brew ?? null;
  const { userId } = useCurrentUser();

  // Inventory-only: loser Tee aus inventory statt looseTeas
  const looseTeasFromInventory = (
    useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []
  ).filter((i): i is InventoryItem => i.kind === "loose_tea" && isActive(i));

  const [teaId, setTeaId] = useState(editing?.item_id ?? "");
  const [volumeStr, setVolumeStr] = useState(String(editing?.volume_ml ?? 1000));
  const [teaGStr, setTeaGStr] = useState(String(editing?.tea_amount_g ?? 12));
  const [tempStr, setTempStr] = useState(String(editing?.water_temp_c ?? 80));
  const [steepStr, setSteepStr] = useState(secondsToMmss(editing?.steep_time_s ?? 210));
  const [costStr, setCostStr] = useState(String(editing?.cost_eur ?? 0));
  const [note, setNote] = useState(editing?.note ?? "");
  const [time, setTime] = useState(
    editing ? toLocalInputValue(new Date(editing.time)) : toLocalInputValue(new Date())
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const tea = looseTeasFromInventory.find((t) => t.id === teaId) ?? null;

  function parseNum(s: string): number {
    return parseFloat(s.replace(",", ".")) || 0;
  }

  function recalcFor(volStr: string, id = teaId) {
    const t = looseTeasFromInventory.find((x) => x.id === id);
    if (!t) return;
    const vol = parseNum(volStr);
    const gpl = t.gramm_pro_liter ?? 12;
    const g = Math.round(gpl * (vol / 1000) * 10) / 10;
    setTeaGStr(String(g));
    const preis = t.preis_pro_100g ?? 0;
    setCostStr(String(Math.round(g * (preis / 100) * 100) / 100));
  }

  function pickTea(id: string) {
    setTeaId(id);
    const t = looseTeasFromInventory.find((x) => x.id === id);
    if (t) {
      if (t.tassengroesse_ml) setVolumeStr(String(t.tassengroesse_ml));
      recalcFor(t.tassengroesse_ml ? String(t.tassengroesse_ml) : volumeStr, id);
    } else {
      recalcFor(volumeStr, id);
    }
  }

  async function save() {
    if (!tea) {
      setError("Bitte einen losen Tee auswählen.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const steepS = mmssToSeconds(steepStr);
      const base: Brew = {
        id: editing?.id ?? makeId("BR"),
        time: time.length === 16 ? time + ":00" : time,
        category: "bruehung",
        name: tea.name,
        item_id: tea.id,
        volume_ml: parseNum(volumeStr),
        tea_amount_g: parseNum(teaGStr),
        water_temp_c: parseNum(tempStr),
        steep_time_s: steepS,
        steep_time: secondsToMmss(steepS),
        cost_eur: parseNum(costStr),
        color: tea.color,
        note: note.trim() || undefined
      };

      if (editing) {
        await updateBrew(editing, base, userId);
      } else {
        await createBrew(base, userId);
      }
      props.onClose();
    } catch (e) {
      setError("Fehler beim Speichern: " + (e instanceof Error ? e.message : String(e)));
      setSaving(false);
    }
  }

  return (
    <Modal title={editing ? "Brühung bearbeiten" : "Brühung eintragen"} onClose={props.onClose}>
      <label className="field">
        <span>Tee (lose)</span>
        <select value={teaId} onChange={(e) => pickTea(e.target.value)}>
          <option value="">– auswählen –</option>
          {looseTeasFromInventory.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        {looseTeasFromInventory.length === 0 && (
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
          <span>Temperatur (°C)</span>
          <input
            type="text"
            inputMode="decimal"
            value={tempStr}
            onChange={(e) => setTempStr(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Ziehzeit (MM:SS)</span>
          <input
            type="text"
            inputMode="text"
            placeholder="03:30"
            value={steepStr}
            onChange={(e) => setSteepStr(e.target.value)}
          />
        </label>
      </div>
      <p className="muted" style={{ fontSize: "0.82rem", marginTop: -4 }}>
        Ziehzeit: {steepStr} = {mmssToSeconds(steepStr)} Sekunden
      </p>

      <div className="field-row">
        <label className="field">
          <span>Kosten (€)</span>
          <input
            type="text"
            inputMode="decimal"
            value={costStr}
            onChange={(e) => setCostStr(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Zeitpunkt</span>
          <input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>

      <label className="field">
        <span>Notiz (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z.B. Bewertung, Aufguss-Nr., ..." />
      </label>

      {error && <div className="form-error">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose} disabled={saving}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern …" : editing ? "Änderungen speichern" : "Brühung speichern"}
        </button>
      </div>
    </Modal>
  );
}
