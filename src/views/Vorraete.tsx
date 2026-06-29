// Vorräte: Inventory-Verwaltung (alle Artikel aus db.inventory).
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { Icon } from "../components/Icon";
import { TeaModal, BagTeaModal } from "../components/TeaModals";
import { RestockModal } from "../components/RestockModal";
import { chargeSummary, db, nowIso } from "../db/db";
import { isActive } from "../db/repository";
import { notifyChange } from "../lib/sync";
import { fmtEur } from "../lib/format";
import { InventoryItem, InventoryLot, KIND_LABEL } from "../types";

/** Mengen-Anzeige: ganze Zahlen ohne Nachkomma, sonst eine Stelle mit Komma. */
function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}

/** FIFO-Sortierung (ältester Einkauf zuerst) — wie getLotsForItem. */
function sortFifo(a: InventoryLot, b: InventoryLot): number {
  return a.purchased_at === b.purchased_at
    ? (a.created_at || "").localeCompare(b.created_at || "")
    : a.purchased_at.localeCompare(b.purchased_at);
}




export function Vorraete() {
  const inventory = (useLiveQuery(() => db.inventory.orderBy("name").toArray(), []) ?? []).filter(isActive);
  const allLots = useLiveQuery(() => db.inventoryLots.toArray(), []) ?? [];
  const [filter, setFilter] = useState<string>("all");
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [addKind, setAddKind] = useState<string | null>(null);
  const [restockItem, setRestockItem] = useState<InventoryItem | null>(null);

  // Lots je Artikel (FIFO-sortiert) für die Chargen-Anzeige
  const lotsByItem = useMemo(() => {
    const map = new Map<string, InventoryLot[]>();
    for (const l of allLots) {
      if (l.deleted_at) continue;
      const arr = map.get(l.item_id) ?? [];
      arr.push(l);
      map.set(l.item_id, arr);
    }
    for (const arr of map.values()) arr.sort(sortFifo);
    return map;
  }, [allLots]);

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
        {filtered.map((item) => {
          const lots = lotsByItem.get(item.id);
          const summary = lots && lots.length > 0 ? chargeSummary(item, lots) : null;
          return (
          <li key={item.id} className="card" style={{ marginBottom: 8, padding: "12px 16px", display: "block" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
                <button className="icon-btn" onClick={() => setRestockItem(item)} aria-label="Nachkaufen" title="Nachkaufen">
                  <Icon name="plus" size={15} />
                </button>
                <button className="icon-btn" onClick={() => setEditItem(item)} aria-label="Bearbeiten">
                  <Icon name="edit" size={15} />
                </button>
                <button className="icon-btn danger" onClick={() => archive(item)} aria-label="Archivieren">
                  <Icon name="trash" size={15} />
                </button>
              </span>
            </div>

            {summary && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--hairline)", fontSize: "0.8rem" }}>
                <div>
                  <span className="muted">Bestand: </span>
                  <strong>{fmtQty(summary.totalDisplay)} {summary.unit}</strong>
                </div>
                {summary.current && (
                  <div className="muted" style={{ marginTop: 4 }}>
                    Aktuelle Charge: {fmtQty(summary.current.remainingDisplay)} {summary.current.unit}
                    {summary.current.vendor ? " · " + summary.current.vendor : ""}
                    {" · " + fmtEur(summary.current.unitPrice) + " / " + summary.current.unit}
                  </div>
                )}
                {summary.further.length > 0 && (
                  <div className="muted" style={{ marginTop: 4 }}>
                    <div>Weitere Chargen:</div>
                    {summary.further.map((line) => (
                      <div key={line.lot.id} style={{ marginTop: 2 }}>
                        {fmtQty(line.remainingDisplay)} {line.unit}
                        {line.vendor ? " · " + line.vendor : ""}
                        {" · " + fmtEur(line.unitPrice) + " / " + line.unit}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </li>
          );
        })}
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
      {restockItem && (
        <RestockModal item={restockItem} onClose={() => setRestockItem(null)} />
      )}
    </div>
  );
}
