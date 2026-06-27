// TeaModals: Inventory-basierte Modals für Loser Tee und Beuteltee.
// v0.15.0: Alle Artikel aus db.inventory (kind === "loose_tea" / "bag_tea").
import { useState } from "react";
import { db, makeId, nowIso } from "../db/db";
import { notifyChange } from "../lib/sync";
import { InventoryItem } from "../types";
import { Icon } from "./Icon";
import { Modal } from "./Ui";

// ---- Loser Tee ----
export function TeaModal(props: { item?: InventoryItem; onClose: () => void }) {
  const e = props.item;
  const [name, setName] = useState(e?.name ?? "");
  const [farbe, setFarbe] = useState(e?.color ?? "#5B8BD9");
  const [herkunft, setHerkunft] = useState(e?.herkunft ?? "");
  const [preis100g, setPreis100g] = useState(String(e?.preis_pro_100g ?? ""));
  const [grammLiter, setGrammLiter] = useState(String(e?.gramm_pro_liter ?? "12"));
  const [bestandG, setBestandG] = useState(String(e?.bestand_g ?? "0"));
  const [tassenml, setTassenml] = useState(String(e?.tassengroesse_ml ?? "250"));
  const [trackStock, setTrackStock] = useState(e?.track_stock !== false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function parseNum(s: string) { return parseFloat(s.replace(",", ".")) || 0; }

  async function save() {
    if (!name.trim()) { setError("Name fehlt."); return; }
    setSaving(true);
    const now = nowIso();
    const item: InventoryItem = {
      id: e?.id ?? makeId("IV"),
      kind: "loose_tea",
      name: name.trim(),
      color: farbe,
      herkunft: herkunft.trim(),
      preis_pro_100g: parseNum(preis100g),
      gramm_pro_liter: parseNum(grammLiter) || 12,
      bestand_g: parseNum(bestandG),
      tassengroesse_ml: parseNum(tassenml) || 250,
      track_stock: trackStock,
      created_at: e?.created_at ?? now,
      updated_at: now,
      sync_status: "dirty",
      user_id: e?.user_id ?? "local",
    };
    await db.inventory.put(item);
    notifyChange();
    setSaving(false);
    props.onClose();
  }

  return (
    <Modal title={e ? "Tee bearbeiten" : "Neuer loser Tee"} onClose={props.onClose}>
      <div className="field">
        <span>Name</span>
        <input type="text" value={name} onChange={(ev) => setName(ev.target.value)} placeholder="z.B. Oolongzeit" />
      </div>
      <div className="field">
        <span>Farbe</span>
        <input type="color" value={farbe} onChange={(ev) => setFarbe(ev.target.value)} />
      </div>
      <div className="field">
        <span>Herkunft / Beschreibung</span>
        <input type="text" value={herkunft} onChange={(ev) => setHerkunft(ev.target.value)} placeholder="optional" />
      </div>
      <div className="field">
        <span>Preis / 100 g (€)</span>
        <input type="text" inputMode="decimal" value={preis100g} onChange={(ev) => setPreis100g(ev.target.value)} placeholder="z.B. 3.50" />
      </div>
      <div className="field">
        <span>Gramm / Liter</span>
        <input type="text" inputMode="numeric" value={grammLiter} onChange={(ev) => setGrammLiter(ev.target.value)} />
      </div>
      <div className="field">
        <span>Bestand (g)</span>
        <input type="text" inputMode="numeric" value={bestandG} onChange={(ev) => setBestandG(ev.target.value)} />
      </div>
      <div className="field">
        <span>Standard-Tassengröße (ml)</span>
        <input type="text" inputMode="numeric" value={tassenml} onChange={(ev) => setTassenml(ev.target.value)} />
      </div>
      <div className="field">
        <span>Bestand tracken</span>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={trackStock} onChange={(ev) => setTrackStock(ev.target.checked)} />
          Bestand bei Brühungen reduzieren
        </label>
      </div>
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern..." : e ? "Speichern" : "Anlegen"}
        </button>
      </div>
    </Modal>
  );
}

// ---- Beuteltee ----
export function BagTeaModal(props: { item?: InventoryItem; onClose: () => void }) {
  const e = props.item;
  const [name, setName] = useState(e?.name ?? "");
  const [farbe, setFarbe] = useState(e?.color ?? "#c12020");
  const [marke, setMarke] = useState(e?.brand ?? "");
  const [preisBeutel, setPreisBeutel] = useState(String(e?.preis_pro_stueck ?? ""));
  const [bestandStueck, setBestandStueck] = useState(String(e?.bestand_stueck ?? "0"));
  const [stueckProPackung, setStueckProPackung] = useState(String(e?.stueck_pro_packung ?? "20"));
  const [tassenml, setTassenml] = useState(String(e?.tassengroesse_ml ?? "250"));
  const [trackStock, setTrackStock] = useState(e?.track_stock !== false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function parseNum(s: string) { return parseFloat(s.replace(",", ".")) || 0; }

  async function save() {
    if (!name.trim()) { setError("Name fehlt."); return; }
    setSaving(true);
    const now = nowIso();
    const item: InventoryItem = {
      id: e?.id ?? makeId("IV"),
      kind: "bag_tea",
      name: name.trim(),
      color: farbe,
      brand: marke.trim(),
      preis_pro_stueck: parseNum(preisBeutel),
      bestand_stueck: parseNum(bestandStueck),
      stueck_pro_packung: parseNum(stueckProPackung) || 20,
      tassengroesse_ml: parseNum(tassenml) || 250,
      track_stock: trackStock,
      created_at: e?.created_at ?? now,
      updated_at: now,
      sync_status: "dirty",
      user_id: e?.user_id ?? "local",
    };
    await db.inventory.put(item);
    notifyChange();
    setSaving(false);
    props.onClose();
  }

  return (
    <Modal title={e ? "Beuteltee bearbeiten" : "Neuer Beuteltee"} onClose={props.onClose}>
      <div className="field">
        <span>Name</span>
        <input type="text" value={name} onChange={(ev) => setName(ev.target.value)} placeholder="z.B. English Breakfast" />
      </div>
      <div className="field">
        <span>Farbe</span>
        <input type="color" value={farbe} onChange={(ev) => setFarbe(ev.target.value)} />
      </div>
      <div className="field">
        <span>Marke</span>
        <input type="text" value={marke} onChange={(ev) => setMarke(ev.target.value)} placeholder="optional" />
      </div>
      <div className="field">
        <span>Preis / Beutel (€)</span>
        <input type="text" inputMode="decimal" value={preisBeutel} onChange={(ev) => setPreisBeutel(ev.target.value)} placeholder="z.B. 0.25" />
      </div>
      <div className="field">
        <span>Bestand (Stück)</span>
        <input type="text" inputMode="numeric" value={bestandStueck} onChange={(ev) => setBestandStueck(ev.target.value)} />
      </div>
      <div className="field">
        <span>Stück / Packung</span>
        <input type="text" inputMode="numeric" value={stueckProPackung} onChange={(ev) => setStueckProPackung(ev.target.value)} />
      </div>
      <div className="field">
        <span>Standard-Tassengröße (ml)</span>
        <input type="text" inputMode="numeric" value={tassenml} onChange={(ev) => setTassenml(ev.target.value)} />
      </div>
      <div className="field">
        <span>Bestand tracken</span>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={trackStock} onChange={(ev) => setTrackStock(ev.target.checked)} />
          Bestand bei Eintrag reduzieren
        </label>
      </div>
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern..." : e ? "Speichern" : "Anlegen"}
        </button>
      </div>
    </Modal>
  );
}
