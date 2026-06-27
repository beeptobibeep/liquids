// ShortcutModal v0.15.0 — Shortcuts verwalten.
// Tee-Auswahl aus inventory (nicht mehr looseTeas/bagTeas).
// QuickButtons sind gerätelokal — kein Cloud-Sync, kein notifyChange.
// Lokale Zeitstempel werden via stampNew-ähnlicher Logik gesetzt.

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, makeId, nowIso } from "../db/db";
import { isActive } from "../db/repository";
import { COFFEE_SUB_LABEL, CoffeeSub, InventoryItem, QuickButton } from "../types";
import { Icon } from "./Icon";
import { Modal } from "./Ui";

type SourceKind = "wasser" | "kaffee" | "loser_tee" | "beuteltee" | "sonstiges";

const SOURCE_LABEL: Record<SourceKind, string> = {
  wasser: "Wasser",
  kaffee: "Kaffee",
  loser_tee: "Loser Tee",
  beuteltee: "Beuteltee",
  sonstiges: "Sonstiges"
};

const SOURCE_ICON: Record<SourceKind, string> = {
  wasser: "drop",
  kaffee: "cup",
  loser_tee: "leaf",
  beuteltee: "bag",
  sonstiges: "cup"
};

const DEFAULT_VOLUMES: Record<SourceKind, number> = {
  wasser: 300,
  kaffee: 155,
  loser_tee: 250,
  beuteltee: 250,
  sonstiges: 250
};

export function ShortcutModal(props: {
  editing?: QuickButton;
  onClose: () => void;
}) {
  // Inventory-only: loser Tee und Beuteltee aus inventory
  const allInventory = (useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []).filter(isActive);
  const looseTeasInv = allInventory.filter((i): i is InventoryItem => i.kind === "loose_tea");
  const bagTeasInv = allInventory.filter((i): i is InventoryItem => i.kind === "bag_tea");

  function initKind(): SourceKind {
    const e = props.editing;
    if (!e) return "wasser";
    if (e.source_type === "sonstiges") return "sonstiges";
    if (e.source_type === "tea") return e.category === "loser_tee" ? "loser_tee" : "beuteltee";
    return e.category as SourceKind;
  }

  const [kind, setKind] = useState<SourceKind>(initKind());
  const [teaId, setTeaId] = useState<string>(props.editing?.item_id ?? "");
  const [coffeeSub, setCoffeeSub] = useState<CoffeeSub>(props.editing?.coffee_sub ?? "jura_buero");
  const [volumeStr, setVolumeStr] = useState<string>(
    props.editing?.volume_ml && props.editing.volume_ml > 0
      ? String(props.editing.volume_ml)
      : String(DEFAULT_VOLUMES[initKind()])
  );
  const [sonstigesName, setSonstigesName] = useState<string>(props.editing?.sonstiges_name ?? "");
  const [customLabel, setCustomLabel] = useState<string>(props.editing?.custom_label ?? "");
  const [error, setError] = useState<string>("");
  const [saving, setSaving] = useState(false);

  function parseNum(s: string): number {
    return parseFloat(s.replace(",", ".")) || 0;
  }

  function switchKind(k: SourceKind) {
    setKind(k);
    setTeaId("");
    setError("");
    setVolumeStr(String(DEFAULT_VOLUMES[k]));
  }

  function pickTea(id: string) {
    setTeaId(id);
    if (kind === "loser_tee") {
      const t = looseTeasInv.find((x) => x.id === id);
      if (t) setVolumeStr(String(t.tassengroesse_ml ?? 250));
    } else if (kind === "beuteltee") {
      const t = bagTeasInv.find((x) => x.id === id);
      if (t) setVolumeStr(String(t.tassengroesse_ml ?? t.ml_pro_stueck ?? 250));
    }
  }

  async function save() {
    setError("");
    const volume = parseNum(volumeStr);

    if ((kind === "loser_tee" || kind === "beuteltee") && !teaId) {
      setError("Bitte einen Tee auswählen.");
      return;
    }
    if (kind === "sonstiges" && !sonstigesName.trim()) {
      setError("Bitte einen Namen für das Getränk eingeben.");
      return;
    }
    if (!volume || volume <= 0) {
      setError("Bitte ein gültiges Volumen angeben.");
      return;
    }

    setSaving(true);

    const buttons = await db.quickButtons.orderBy("position").toArray();
    const maxPos = buttons.length > 0 ? Math.max(...buttons.map((b) => b.position)) + 1 : 0;
    const pos = props.editing ? props.editing.position : maxPos;
    const now = nowIso();

    let qb: QuickButton;

    if (kind === "loser_tee" || kind === "beuteltee") {
      qb = {
        id: props.editing?.id ?? makeId("QB"),
        source_type: "tea",
        category: kind,
        item_id: teaId,
        coffee_sub: undefined,
        volume_ml: volume,
        sonstiges_name: undefined,
        custom_label: customLabel.trim(),
        custom_sub: "",
        state: props.editing?.state ?? "active",
        position: pos,
        created_at: props.editing?.created_at ?? now,
        updated_at: now
      };
    } else if (kind === "kaffee") {
      qb = {
        id: props.editing?.id ?? makeId("QB"),
        source_type: "category",
        category: "kaffee",
        item_id: null,
        coffee_sub: coffeeSub,
        volume_ml: volume,
        sonstiges_name: undefined,
        custom_label: customLabel.trim(),
        custom_sub: "",
        state: props.editing?.state ?? "active",
        position: pos,
        created_at: props.editing?.created_at ?? now,
        updated_at: now
      };
    } else if (kind === "sonstiges") {
      qb = {
        id: props.editing?.id ?? makeId("QB"),
        source_type: "sonstiges",
        category: "sonstiges",
        item_id: null,
        coffee_sub: undefined,
        volume_ml: volume,
        sonstiges_name: sonstigesName.trim(),
        custom_label: customLabel.trim(),
        custom_sub: "",
        state: props.editing?.state ?? "active",
        position: pos,
        created_at: props.editing?.created_at ?? now,
        updated_at: now
      };
    } else {
      // wasser
      qb = {
        id: props.editing?.id ?? makeId("QB"),
        source_type: "category",
        category: "wasser",
        item_id: null,
        coffee_sub: undefined,
        volume_ml: volume,
        sonstiges_name: undefined,
        custom_label: customLabel.trim(),
        custom_sub: "",
        state: props.editing?.state ?? "active",
        position: pos,
        created_at: props.editing?.created_at ?? now,
        updated_at: now
      };
    }

    // Nur lokal speichern — kein notifyChange (kein Sync für QuickButtons)
    await db.quickButtons.put(qb);
    setSaving(false);
    props.onClose();
  }

  const kinds: SourceKind[] = ["wasser", "kaffee", "loser_tee", "beuteltee", "sonstiges"];

  return (
    <Modal
      title={props.editing ? "Shortcut bearbeiten" : "Neuer Shortcut"}
      onClose={props.onClose}
    >
      <div className="field">
        <span>Getränkeart</span>
        <div className="seg-row" style={{ flexWrap: "wrap" }}>
          {kinds.map((k) => (
            <button
              key={k}
              className={"seg" + (kind === k ? " seg-active" : "")}
              onClick={() => switchKind(k)}
            >
              <Icon name={SOURCE_ICON[k]} size={15} />
              {SOURCE_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      {kind === "loser_tee" && (
        <div className="field">
          <span>Tee auswählen</span>
          {looseTeasInv.length === 0 ? (
            <p className="muted" style={{ margin: "4px 0" }}>
              Noch kein loser Tee im Vorrat. Zuerst unter „Vorräte" anlegen.
            </p>
          ) : (
            <select value={teaId} onChange={(e) => pickTea(e.target.value)}>
              <option value="">– Tee wählen –</option>
              {looseTeasInv.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {kind === "beuteltee" && (
        <div className="field">
          <span>Tee auswählen</span>
          {bagTeasInv.length === 0 ? (
            <p className="muted" style={{ margin: "4px 0" }}>
              Noch kein Beuteltee im Vorrat. Zuerst unter „Vorräte" anlegen.
            </p>
          ) : (
            <select value={teaId} onChange={(e) => pickTea(e.target.value)}>
              <option value="">– Tee wählen –</option>
              {bagTeasInv.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {kind === "kaffee" && (
        <div className="field">
          <span>Kaffeequelle</span>
          <div className="seg-row">
            {(Object.entries(COFFEE_SUB_LABEL) as [CoffeeSub, string][]).map(([k, label]) => (
              <button
                key={k}
                className={"seg" + (coffeeSub === k ? " seg-active" : "")}
                onClick={() => setCoffeeSub(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {kind === "sonstiges" && (
        <div className="field">
          <span>Name des Getränks</span>
          <input
            type="text"
            placeholder="z.B. Leitungswasser, Saft, Smoothie …"
            value={sonstigesName}
            onChange={(e) => setSonstigesName(e.target.value)}
          />
        </div>
      )}

      <div className="field">
        <span>Volumen (ml)</span>
        <input
          type="text"
          inputMode="numeric"
          value={volumeStr}
          onChange={(e) => setVolumeStr(e.target.value)}
        />
        <div className="quick-volumes">
          {[150, 200, 250, 300, 350, 400, 500].map((v) => (
            <button key={v} className="chip" onClick={() => setVolumeStr(String(v))}>
              {v} ml
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Eigene Beschriftung (optional)</span>
        <input
          type="text"
          placeholder="Leer = automatischer Name"
          value={customLabel}
          onChange={(e) => setCustomLabel(e.target.value)}
        />
      </div>

      {error && <div className="form-error">{error}</div>}

      <div className="modal-actions">
        <button className="btn ghost" onClick={props.onClose} disabled={saving}>Abbrechen</button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Speichern …" : props.editing ? "Speichern" : "Shortcut anlegen"}
        </button>
      </div>
    </Modal>
  );
}
