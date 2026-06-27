// Vorräte: Inventory-Verwaltung (alle Artikel aus db.inventory).
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Icon } from "../components/Icon";
import { TeaModal, BagTeaModal } from "../components/TeaModals";
import { db, nowIso, makeId } from "../db/db";
import { isActive } from "../db/repository";
import { notifyChange } from "../lib/sync";
import { fmtEur } from "../lib/format";
import { InventoryItem, InventoryKind, KIND_LABEL } from "../types";




export function Vorraete() {
  const inventory = (useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []).filter(isActive);
  const [filter, setFilter] = useState<string>("all");
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [addKind, setAddKind] = useState<string | null>(null);

  const filtered = filter === "all" ? inventory : inventory.filter((i) => i.kind === filter);

  async function archive(item: InventoryItem) {
    if (!confirm(item.name + " archivieren?")) return;
    const now = nowIso();
    await db.inventory.update(item.id, { deleted_at: now, updated_at: now, sync_status: "dirty" });
    notifyChange();
  }

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>Vorräte</h1>
          <p className="muted">{inventory.length} Artikel</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn ghost" onClick={() => setAddKind("bag_tea")}>
            <Icon name="bag" size={15} /> Beuteltee
          </button>
          <button className="btn primary" onClick={() => setAddKind("loose_tea")}>
            <Icon name="plus" size={15} /> Loser Tee
          </button>
        </div>
      </div>

      <div className="seg-row" style={{ marginBottom: 16 }}>
        {(["all", "loose_tea", "bag_tea"] as const).map((k) => (
          <button
            key={k}
            className={"seg" + (filter === k ? " seg-active" : "")}
            onClick={() => setFilter(k)}
          >
            {k === "all" ? "Alle" : KIND_LABEL[k]}
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="empty-state card">
          <div className="empty-state-icon"><Icon name="leaf" size={36} /></div>
          <h3>Keine Artikel</h3>
          <p className="muted">Füge deinen ersten Artikel hinzu.</p>
        </div>
      )}

      <ul className="entry-list">
        {filtered.map((item) => (
          <li key={item.id} className="card" style={{ marginBottom: 8, padding: "12px 16px" }}>
            <span className="entry-icon" style={{ color: item.color, background: item.color + "1f" }}>
              <Icon name={item.kind === "loose_tea" || item.kind === "bag_tea" ? "leaf" : item.kind.startsWith("coffee") ? "cup" : "drop"} size={16} />
            </span>
            <span className="entry-name">
              <strong>{item.name}</strong>
              <small className="muted">
                {" · "}{KIND_LABEL[item.kind] ?? item.kind}
                {item.track_stock !== false && item.bestand_g !== undefined ? " · " + item.bestand_g + " g" : ""}
                {item.track_stock !== false && item.bestand_stueck !== undefined ? " · " + item.bestand_stueck + " Stk" : ""}
              </small>
            </span>
            {item.preis_pro_100g !== undefined && item.preis_pro_100g > 0 && (
              <span className="muted" style={{ fontSize: "0.82rem" }}>{fmtEur(item.preis_pro_100g)} / 100g</span>
            )}
            {item.preis_pro_stueck !== undefined && item.preis_pro_stueck > 0 && (
              <span className="muted" style={{ fontSize: "0.82rem" }}>{fmtEur(item.preis_pro_stueck)} / Btl</span>
            )}
            <span className="row-actions">
              <button className="icon-btn" onClick={() => setEditItem(item)} aria-label="Bearbeiten">
                <Icon name="edit" size={15} />
              </button>
              <button className="icon-btn danger" onClick={() => archive(item)} aria-label="Archivieren">
                <Icon name="trash" size={15} />
              </button>
            </span>
          </li>
        ))}
      </ul>

      {(addKind === "loose_tea" || (editItem && editItem.kind === "loose_tea")) && (
        <TeaModal
          item={editItem && editItem.kind === "loose_tea" ? editItem : undefined}
          onClose={() => { setAddKind(null); setEditItem(null); }}
        />
      )}
      {(addKind === "bag_tea" || (editItem && editItem.kind === "bag_tea")) && (
        <BagTeaModal
          item={editItem && editItem.kind === "bag_tea" ? editItem : undefined}
          onClose={() => { setAddKind(null); setEditItem(null); }}
        />
      )}
    </div>
  );
}
