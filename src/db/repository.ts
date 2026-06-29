// Repository-Schicht: zentrale Schreiboperationen.
// v0.15.0:
//   - Inventory-only: kein aktiver Zugriff auf looseTeas/bagTeas mehr
//   - track_stock Guard bei allen Brew-Operationen
//   - PreparedBrew CRUD mit Idempotenz-Schutz
//   - Legacy-Spiegel (mirrorToLooseTea/mirrorToBagTea) entfernt

import { BagTea, Brew, DrinkEvent, InventoryItem, LooseTea, PreparedBrew, PreparedBrewStatus } from "../types";
import { adjustLooseStock, adjustStock, createPurchaseLot, db, makeId, nowIso, RestockInput, stampNew, stampUpdate } from "./db";
import { notifyChange } from "../lib/sync";

export function isActive<T extends { deleted_at?: string }>(x: T): boolean {
  return !x.deleted_at;
}

// ============================================================
// Tee-Verbrauch (aus inventory)
// ============================================================

export async function usedGramsOf(ev: DrinkEvent): Promise<number> {
  if (ev.category !== "loser_tee") return 0;
  if (typeof ev.tea_amount_g === "number") return ev.tea_amount_g;
  if (!ev.item_id) return 0;
  const inv = await db.inventory.get(ev.item_id);
  if (inv?.gramm_pro_liter) return Math.round(inv.gramm_pro_liter * (ev.volume_ml / 1000) * 10) / 10;
  return 0;
}

export function usedStueckOf(ev: DrinkEvent): number {
  return ev.inventory_consumed ?? (
    (ev.category === "beuteltee" || ev.category === "kaffee") && ev.item_id ? 1 : 0
  );
}

// ============================================================
// Trink-Events
// ============================================================

export async function createDrinkEvent(ev: DrinkEvent, userId: string): Promise<void> {
  // v0.15.1: DrinkEvents reduzieren standardmäßig KEINEN trockenen Inventory-Bestand.
  // Bestandsabzug passiert bei BrewEvents (createBrew) und PreparedBrew-Abschluss.
  // Nur wenn explizit stock_adjustment_mode === "deduct_inventory" gesetzt:
  if (ev.stock_adjustment_mode === "deduct_inventory") {
    if (ev.category === "loser_tee" && ev.tea_amount_g) {
      await adjustLooseStock(ev.item_id, -ev.tea_amount_g);
    } else {
      const stueck = usedStueckOf(ev);
      if (stueck && ev.item_id) await adjustStock(ev.item_id, 0, -stueck);
    }
  }
  await db.events.put(stampNew(ev, userId));
  notifyChange();
}

export async function updateDrinkEvent(oldEv: DrinkEvent, newEv: DrinkEvent, userId: string): Promise<void> {
  // Gutschrift nur wenn der alte Event auch wirklich Bestand abgezogen hat
  if (oldEv.stock_adjustment_mode === "deduct_inventory") {
    if (oldEv.category === "loser_tee") {
      const oldUsed = await usedGramsOf(oldEv);
      if (oldUsed) await adjustLooseStock(oldEv.item_id, +oldUsed);
    } else {
      const oldStueck = usedStueckOf(oldEv);
      if (oldStueck && oldEv.item_id) await adjustStock(oldEv.item_id, 0, +oldStueck);
    }
  }
  // Abzug nur wenn neuer Event Bestand reduzieren soll
  if (newEv.stock_adjustment_mode === "deduct_inventory") {
    if (newEv.category === "loser_tee" && newEv.tea_amount_g) {
      await adjustLooseStock(newEv.item_id, -newEv.tea_amount_g);
    } else {
      const newStueck = usedStueckOf(newEv);
      if (newStueck && newEv.item_id) await adjustStock(newEv.item_id, 0, -newStueck);
    }
  }
  await db.events.put({ ...stampUpdate({ ...oldEv, ...newEv }, userId), created_at: oldEv.created_at });
  notifyChange();
}

export async function deleteDrinkEvent(ev: DrinkEvent): Promise<void> {
  // Gutschrift nur wenn der Event Bestand abgezogen hatte
  if (ev.stock_adjustment_mode === "deduct_inventory") {
    if (ev.category === "loser_tee") {
      const used = await usedGramsOf(ev);
      if (used) await adjustLooseStock(ev.item_id, +used);
    } else {
      const stueck = usedStueckOf(ev);
      if (stueck && ev.item_id) await adjustStock(ev.item_id, 0, +stueck);
    }
  }
  await db.events.put({ ...stampUpdate(ev), deleted_at: nowIso() });
  notifyChange();
}

// ============================================================
// Brühungen — mit track_stock Guard
// ============================================================

export async function createBrew(brew: Brew, userId: string): Promise<void> {
  // adjustLooseStock prüft intern track_stock über adjustStock
  await adjustLooseStock(brew.item_id, -brew.tea_amount_g);
  await db.brews.put(stampNew(brew, userId));
  notifyChange();
}

export async function updateBrew(oldBrew: Brew, newBrew: Brew, userId: string): Promise<void> {
  // Gutschrift des alten Eintrags
  await adjustLooseStock(oldBrew.item_id, +oldBrew.tea_amount_g);
  // Abzug des neuen Eintrags
  await adjustLooseStock(newBrew.item_id, -newBrew.tea_amount_g);
  await db.brews.put({ ...stampUpdate({ ...oldBrew, ...newBrew }, userId), created_at: oldBrew.created_at });
  notifyChange();
}

export async function deleteBrew(brew: Brew): Promise<void> {
  await adjustLooseStock(brew.item_id, +brew.tea_amount_g);
  await db.brews.put({ ...stampUpdate(brew), deleted_at: nowIso() });
  notifyChange();
}

// ============================================================
// Inventory
// ============================================================

export async function createInventoryItem(item: InventoryItem, userId: string): Promise<void> {
  const stamped = stampNew(item, userId);
  await db.inventory.put(stamped);
  notifyChange();
}

export async function updateInventoryItem(old: InventoryItem, updated: InventoryItem, userId: string): Promise<void> {
  const stamped = { ...stampUpdate({ ...old, ...updated }, userId), created_at: old.created_at };
  await db.inventory.put(stamped);
  notifyChange();
}

export async function deleteInventoryItem(item: InventoryItem): Promise<void> {
  const deletedAt = nowIso();
  await db.inventory.put({ ...stampUpdate(item), deleted_at: deletedAt });
  notifyChange();
}

/**
 * Nachkaufen: speichert einen neuen Einkauf als eigene Charge (Lot), ohne den alten
 * Preis zu überschreiben. Seedet bei Bedarf eine Anfangscharge aus dem Altbestand und
 * erhöht den Aggregat-Bestand. Verbrauch läuft danach FIFO gegen die Chargen.
 *
 * Hinweis: inventoryLots ist v1 gerätelokal (kein notifyChange für die Charge selbst nötig),
 * aber die Aggregat-Bestandsänderung am Item soll synchronisiert werden → notifyChange().
 */
export async function restockInventoryItem(itemId: string, input: RestockInput, _userId: string): Promise<void> {
  await createPurchaseLot(itemId, input);
  notifyChange();
}

// ============================================================
// PreparedBrews (v0.15)
// ============================================================

export async function createPreparedBrew(pb: PreparedBrew, userId: string): Promise<void> {
  await db.preparedBrews.put(stampNew(pb, userId));
  notifyChange();
}

/**
 * Prepared Brew als "brewed" finalisieren.
 * Erzeugt einen echten brew_event. Idempotent (doppelter Aufruf erzeugt keinen zweiten Event).
 * track_stock wird über adjustLooseStock/adjustStock geprüft.
 */
export async function finalizePreparedBrewAsBrewed(
  pbId: string,
  userId: string,
  finalizeTime?: string
): Promise<{ ok: boolean; message: string; brewId?: string }> {
  const pb = await db.preparedBrews.get(pbId);
  if (!pb) return { ok: false, message: "Vorbereitete Brühung nicht gefunden." };

  // Idempotenz: bereits abgeschlossen?
  if (pb.status !== "prepared") {
    if (pb.status === "brewed" && pb.brew_event_id) {
      return { ok: true, message: "Bereits übernommen.", brewId: pb.brew_event_id };
    }
    return { ok: false, message: "Status: " + pb.status + " - nicht uebernommen werden." };
  }

  // brew_event_id bereits gesetzt (race condition Schutz)
  if (pb.brew_event_id) {
    await db.preparedBrews.update(pbId, {
      status: "brewed",
      finalized_at: finalizeTime ?? nowIso(),
      updated_at: nowIso(),
      sync_status: "dirty"
    });
    return { ok: true, message: "Brühung bereits verknüpft.", brewId: pb.brew_event_id };
  }

  const brewId = makeId("BR");
  const now = finalizeTime ?? nowLocalNaive();

  // Inventar-Item für Farbinformation holen
  const invItem = pb.inventory_item_id ? await db.inventory.get(pb.inventory_item_id) : null;
  const color = invItem?.color ?? pb.color_snapshot;
  const costEur = invItem
    ? calcBrewCost(invItem, pb.tea_amount_g)
    : 0;

  const brew: Brew = {
    id: brewId,
    time: now,
    category: "bruehung",
    name: pb.name_snapshot,
    item_id: pb.inventory_item_id,
    volume_ml: pb.volume_ml,
    tea_amount_g: pb.tea_amount_g,
    water_temp_c: 80, // Default — PreparedBrew hat kein Temp-Feld
    steep_time_s: 0,
    steep_time: "00:00",
    cost_eur: costEur,
    color,
    note: pb.note
  };

  // Bestandsabzug (track_stock Guard greift in adjustLooseStock)
  await adjustLooseStock(pb.inventory_item_id, -pb.tea_amount_g);

  // brew_event speichern
  await db.brews.put(stampNew(brew, userId));

  // PreparedBrew abschließen
  await db.preparedBrews.update(pbId, {
    status: "brewed" as PreparedBrewStatus,
    brew_event_id: brewId,
    finalized_at: nowIso(),
    updated_at: nowIso(),
    sync_status: "dirty"
  });

  notifyChange();
  return { ok: true, message: "Brühung übernommen.", brewId };
}

/**
 * Prepared Brew als "discarded" finalisieren.
 * Zieht Bestand ab (track_stock Guard), erzeugt keinen Drink-Event.
 */
export async function finalizePreparedBrewAsDiscarded(
  pbId: string,
  _userId: string
): Promise<{ ok: boolean; message: string }> {
  const pb = await db.preparedBrews.get(pbId);
  if (!pb) return { ok: false, message: "Vorbereitete Brühung nicht gefunden." };

  if (pb.status !== "prepared") {
    return { ok: false, message: "Status: " + pb.status + " - nicht verworfen werden." };
  }

  // Bestandsabzug (track_stock Guard greift)
  await adjustLooseStock(pb.inventory_item_id, -pb.tea_amount_g);

  await db.preparedBrews.update(pbId, {
    status: "discarded" as PreparedBrewStatus,
    finalized_at: nowIso(),
    updated_at: nowIso(),
    sync_status: "dirty"
  });

  notifyChange();
  return { ok: true, message: "Brühung als verworfen markiert." };
}

/**
 * Prepared Brew abbrechen — kein Bestandsabzug, kein Event.
 */
export async function cancelPreparedBrew(
  pbId: string,
  _userId: string
): Promise<{ ok: boolean; message: string }> {
  const pb = await db.preparedBrews.get(pbId);
  if (!pb) return { ok: false, message: "Vorbereitete Brühung nicht gefunden." };

  if (pb.status !== "prepared") {
    return { ok: false, message: "Status: " + pb.status + " - nicht abgebrochen werden." };
  }

  await db.preparedBrews.update(pbId, {
    status: "cancelled" as PreparedBrewStatus,
    finalized_at: nowIso(),
    updated_at: nowIso(),
    sync_status: "dirty"
  });

  notifyChange();
  return { ok: true, message: "Brühung abgebrochen." };
}

// ============================================================
// Legacy-Funktionen (nur noch für Backup-Import-Kompatibilität)
// ============================================================

export async function createLooseTea(tea: LooseTea, userId: string): Promise<void> {
  await db.looseTeas.put(stampNew(tea, userId));
}
export async function updateLooseTea(oldTea: LooseTea, newTea: LooseTea, userId: string): Promise<void> {
  await db.looseTeas.put({ ...stampUpdate({ ...oldTea, ...newTea }, userId), created_at: oldTea.created_at });
}
export async function deleteLooseTea(tea: LooseTea): Promise<void> {
  await db.looseTeas.put({ ...stampUpdate(tea), deleted_at: nowIso() });
}
export async function createBagTea(tea: BagTea, userId: string): Promise<void> {
  await db.bagTeas.put(stampNew(tea, userId));
}
export async function updateBagTea(oldTea: BagTea, newTea: BagTea, userId: string): Promise<void> {
  await db.bagTeas.put({ ...stampUpdate({ ...oldTea, ...newTea }, userId), created_at: oldTea.created_at });
}
export async function deleteBagTea(tea: BagTea): Promise<void> {
  await db.bagTeas.put({ ...stampUpdate(tea), deleted_at: nowIso() });
}

// ============================================================
// Interne Helpers
// ============================================================

function nowLocalNaive(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}

function calcBrewCost(item: InventoryItem, teaAmountG: number): number {
  if (item.kind === "loose_tea" && item.preis_pro_100g) {
    return Math.round(teaAmountG * (item.preis_pro_100g / 100) * 100) / 100;
  }
  return 0;
}
