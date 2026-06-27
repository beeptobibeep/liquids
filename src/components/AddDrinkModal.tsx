// AddDrinkModal v0.15.0 — Getränk anlegen oder bearbeiten.
// Tee-Auswahl kommt ausschließlich aus inventory.
// Kein Zugriff auf looseTeas oder bagTeas-Tabellen mehr.

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { useCurrentUser } from "../lib/auth";
import { db, makeId, preisProStueck } from "../db/db";
import { createDrinkEvent, isActive, updateDrinkEvent } from "../db/repository";
import { toLocalInputValue } from "../lib/format";
import { CATEGORY_LABEL, DrinkCategory, DrinkEvent, InventoryItem } from "../types";
import { Icon } from "./Icon";
import { Modal } from "./Ui";

const DEFAULTS: Record<string, { volume: number; cost: number; color: string }> = {
  wasser: { volume: 300, cost: 0, color: "#4aa3df" },
  kaffee: { volume: 155, cost: 0.25, color: "#8B5E3C" },
  sonstiges: { volume: 250, cost: 0, color: "#5B8BD9" }
};

export function looseTeaCost(volumeMl: number, grammProLiter: number, preisPro100g: number): number {
  const gramm = grammProLiter * (volumeMl / 1000);
  return Math.round(gramm * (preisPro100g / 100) * 10000) / 10000;
}

export function AddDrinkModal(props: {
  onClose: () => void;
  initialCategory?: DrinkCategory;
  event?: DrinkEvent;
}) {
  const editing = props.event ?? null;
  const { userId } = useCurrentUser();

  // Inventory-only: Tees aus inventory
  const allInventory = (useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []).filter(isActive);
  const looseTeasInv = useMemo(
    () => allInventory.filter((i): i is InventoryItem => i.kind === "loose_tea"),
    [allInventory]
  );
  const bagTeasInv = useMemo(
    () => allInventory.filter((i): i is InventoryItem => i.kind === "bag_tea"),
    [allInventory]
  );

  const [category, setCategory] = useState<DrinkCategory>(
    editing?.category ?? props.initialCategory ?? "wasser"
  );
  const [teaId, setTeaId] = useState<string>(editing?.item_id ?? "");
  const [volumeStr, setVolumeStr] = useState<string>(String(editing?.volume_ml ?? DEFAULTS.wasser.volume));
  const [costStr, setCostStr] = useState<string>(String(editing?.cost_eur ?? DEFAULTS.wasser.cost));
  const [costTouched, setCostTouched] = useState(!!editing);
  const [note, setNote] = useState<string>(editing?.note ?? "");
  const [time, setTime] = useState<string>(
    editing ? toLocalInputValue(new Date(editing.time)) : toLocalInputValue(new Date())
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>("");

  const selectedLoose = useMemo(
    () => looseTeasInv.find((t) => t.id === teaId) ?? null,
    [looseTeasInv, teaId]
  );
  const selectedBag = useMemo(
    () => bagTeasInv.find((t) => t.id === teaId) ?? null,
    [bagTeasInv, teaId]
  );

  function parseNum(s: string): number {
    return parseFloat(s.replace(",", ".")) || 0;
  }

  function switchCategory(c: DrinkCategory) {
    setCategory(c);
    setError("");
    setCostTouched(false);
    setTeaId("");
    if (c === "wasser" || c === "kaffee") {
      setVolumeStr(String(DEFAULTS[c].volume));
      setCostStr(String(DEFAULTS[c].cost));
    }
  }

  function pickTea(id: string) {
    setTeaId(id);
    setCostTouched(false);
    if (category === "loser_tee") {
      const t = looseTeasInv.find((x) => x.id === id);
      if (t) {
        setVolumeStr(String(t.tassengroesse_ml ?? 250));
        const cost = looseTeaCost(t.tassengroesse_ml ?? 250, t.gramm_pro_liter ?? 12, t.preis_pro_100g ?? 0);
        setCostStr(String(cost));
      }
    } else if (category === "beuteltee") {
      const t = bagTeasInv.find((x) => x.id === id);
      if (t) {
        setVolumeStr(String(t.tassengroesse_ml ?? t.ml_pro_stueck ?? 250));
        setCostStr(String(preisProStueck(t)));
      }
    }
  }

  function changeVolume(v: number) {
    setVolumeStr(String(v));
    if (!costTouched && category === "loser_tee" && selectedLoose) {
      const cost = looseTeaCost(v, selectedLoose.gramm_pro_liter ?? 12, selectedLoose.preis_pro_100g ?? 0);
      setCostStr(String(cost));
    }
  }

  function changeVolumeStr(s: string) {
    setVolumeStr(s);
    const v = parseNum(s);
    if (!costTouched && category === "loser_tee" && selectedLoose && v > 0) {
      const cost = looseTeaCost(v, selectedLoose.gramm_pro_liter ?? 12, selectedLoose.preis_pro_100g ?? 0);
      setCostStr(String(cost));
    }
  }

  async function save() {
    if ((category === "loser_tee" || category === "beuteltee") && !teaId) {
      setError("Bitte zuerst einen Tee auswaehlen (anlegen unter Vorraete).");
      return;
    }
    const volume = parseNum(volumeStr);
    const cost = parseNum(costStr);
    if (!volume || volume <= 0) {
      setError("Bitte ein gültiges Volumen angeben.");
      return;
    }

    setSaving(true);
    setError("");

    let name = CATEGORY_LABEL[category];
    let color = DEFAULTS[category]?.color ?? "#5B8BD9";

    if (selectedLoose) { name = selectedLoose.name; color = selectedLoose.color; }
    if (selectedBag)   { name = selectedBag.name;   color = selectedBag.color;   }

    const newUsed =
      category === "loser_tee" && selectedLoose
        ? Math.round((selectedLoose.gramm_pro_liter ?? 12) * (volume / 1000) * 10) / 10
        : 0;

    const base: DrinkEvent = {
      id: editing?.id ?? makeId("EV"),
      time: time.length === 16 ? time + ":00" : time,
      category,
      name,
      item_id: teaId || null,
      volume_ml: volume,
      cost_eur: cost,
      color,
      tea_amount_g: newUsed || undefined,
      note: note.trim() || undefined
    };

    try {
      if (editing) {
        await updateDrinkEvent(editing, base, userId);
      } else {
        await createDrinkEvent(base, userId);
      }
      props.onClose();
    } catch (e) {
      setError("Fehler beim Speichern: " + (e instanceof Error ? e.message : String(e)));
      setSaving(false);
    }
  }

  const cats: DrinkCategory[] = ["wasser", "kaffee", "loser_tee", "beuteltee", "sonstiges"];
  const icons: Record<DrinkCategory, string> = {
    wasser: "drop", kaffee: "cup", loser_tee: "leaf", beuteltee: "bag", sonstiges: "cup"
  };

  const currentList = category === "loser_tee" ? looseTeasInv : bagTeasInv;

  return (
    <Modal title={editing ? "Eintrag bearbeiten" : "Getränk eintragen"} onClose={props.onClose}>
      <div className="seg-row">
        {cats.map((c) => (
          <button key={c} className={"seg" + (category === c ? " seg-active" : "")} onClick={() => switchCategory(c)}>
            <Icon name={icons[c]} size={16} /> {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>

      {(category === "loser_tee" || category === "beuteltee") && (
        <label className="field">
          <span>Tee</span>
          <select value={teaId} onChange={(e) => pickTea(e.target.value)}>
            <option value="">– auswählen –</option>
            {currentList.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          {currentList.length === 0 && (
            <small className="muted">Noch kein {category === "loser_tee" ? "loser Tee" : "Beuteltee"} im Vorrat. Bitte unter \"Vorräte" anlegen.</small>
          )}
        </label>
      )}

      <div className="field-row">
        <label className="field">
          <span>Volumen (ml)</span>
          <input type="text" inputMode="decimal" value={volumeStr}
            onChange={(e) => changeVolumeStr(e.target.value)} />
        </label>
        <label className="field">
          <span>Kosten (€)</span>
          <input type="text" inputMode="decimal" value={costStr}
            onChange={(e) => { setCostTouched(true); setCostStr(e.target.value); }} />
        </label>
      </div>

      <div className="quick-volumes">
        {[150, 250, 300, 500].map((v) => (
          <button key={v} className="chip" onClick={() => changeVolume(v)}>{v} ml</button>
        ))}
      </div>

      <label className="field">
        <span>Zeitpunkt</span>
        <input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>

      <label className="field">
        <span>Notiz (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="z.B. zweiter Aufguss, unterwegs, ..." />
      </label>

      {error && <div className="form-error">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose} disabled={saving}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern …" : editing ? "Änderungen speichern" : "Eintrag speichern"}
        </button>
      </div>
    </Modal>
  );
}
