// RestockModal (v0.16) — "Nachkaufen": neuer Einkauf als eigene Charge (Lot).
// Überschreibt NICHT den alten Preis; legt eine neue Charge an und erhöht den Bestand.
import { useState } from "react";
import { restockUnitFor } from "../db/db";
import { restockInventoryItem } from "../db/repository";
import { useCurrentUser } from "../lib/auth";
import { InventoryItem } from "../types";
import { Modal } from "./Ui";

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function parseNum(s: string): number {
  return parseFloat(s.replace(",", ".")) || 0;
}

export function RestockModal(props: { item: InventoryItem; onClose: () => void }) {
  const { item } = props;
  const { userId } = useCurrentUser();
  const { displayUnit } = restockUnitFor(item);

  const [qty, setQty] = useState("");
  const [priceMode, setPriceMode] = useState<"per_unit" | "total">("per_unit");
  const [unitPrice, setUnitPrice] = useState("");
  const [totalPrice, setTotalPrice] = useState("");
  const [vendor, setVendor] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const qtyNum = parseNum(qty);
  const unitPriceNum = parseNum(unitPrice);
  const totalPriceNum = parseNum(totalPrice);

  // Live-Vorschau des jeweils abgeleiteten Werts
  const derivedTotal = priceMode === "per_unit" ? qtyNum * unitPriceNum : totalPriceNum;
  const derivedUnit = priceMode === "total" && qtyNum > 0 ? totalPriceNum / qtyNum : unitPriceNum;

  async function save() {
    if (qtyNum <= 0) { setError("Menge muss größer als 0 sein."); return; }
    const effUnitPrice = priceMode === "per_unit"
      ? unitPriceNum
      : (qtyNum > 0 ? totalPriceNum / qtyNum : 0);
    const effTotal = priceMode === "per_unit" ? qtyNum * unitPriceNum : totalPriceNum;
    setSaving(true);
    await restockInventoryItem(item.id, {
      purchaseQty: qtyNum,
      purchaseUnitPrice: Math.round(effUnitPrice * 10000) / 10000,
      totalPrice: Math.round(effTotal * 100) / 100,
      vendor: vendor.trim() || undefined,
      purchasedAt: date,
      note: note.trim() || undefined
    }, userId);
    setSaving(false);
    props.onClose();
  }

  return (
    <Modal title={"Nachkaufen — " + item.name} onClose={props.onClose}>
      <div className="field">
        <span>Menge ({displayUnit})</span>
        <input
          type="text" inputMode="decimal" value={qty} autoFocus
          onChange={(ev) => setQty(ev.target.value)}
          placeholder={"z.B. 20"}
        />
      </div>

      <div className="field">
        <span>Preis</span>
        <div className="seg-row" style={{ marginBottom: 6 }}>
          <button
            type="button"
            className={"seg" + (priceMode === "per_unit" ? " seg-active" : "")}
            onClick={() => setPriceMode("per_unit")}
          >
            Pro {displayUnit}
          </button>
          <button
            type="button"
            className={"seg" + (priceMode === "total" ? " seg-active" : "")}
            onClick={() => setPriceMode("total")}
          >
            Gesamtpreis
          </button>
        </div>
        {priceMode === "per_unit" ? (
          <input
            type="text" inputMode="decimal" value={unitPrice}
            onChange={(ev) => setUnitPrice(ev.target.value)}
            placeholder={"€ pro " + displayUnit + " — z.B. 5.77"}
          />
        ) : (
          <input
            type="text" inputMode="decimal" value={totalPrice}
            onChange={(ev) => setTotalPrice(ev.target.value)}
            placeholder={"Gesamt € — z.B. 115.40"}
          />
        )}
        {qtyNum > 0 && (derivedTotal > 0 || derivedUnit > 0) && (
          <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            {priceMode === "per_unit"
              ? "Gesamt: " + derivedTotal.toFixed(2) + " €"
              : "Pro " + displayUnit + ": " + derivedUnit.toFixed(2) + " €"}
          </p>
        )}
      </div>

      <div className="field">
        <span>Händler / Quelle (optional)</span>
        <input
          type="text" value={vendor}
          onChange={(ev) => setVendor(ev.target.value)}
          placeholder="z.B. Joybuy"
        />
      </div>

      <div className="field">
        <span>Kaufdatum</span>
        <input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
      </div>

      <div className="field">
        <span>Notiz (optional)</span>
        <input
          type="text" value={note}
          onChange={(ev) => setNote(ev.target.value)}
          placeholder="z.B. Aktion, Charge, …"
        />
      </div>

      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose} disabled={saving}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving || qtyNum <= 0}>
          Nachkauf speichern
        </button>
      </div>
    </Modal>
  );
}
