// Lokale Datenhaltung über IndexedDB (Dexie).
// v0.15.0: PreparedBrews als neuer Store, nicht-destruktiv.
//
// MIGRATION-REGELN:
//   - Bestehende Stores bleiben erhalten (keine Drops)
//   - Neue Stores werden additiv hinzugefügt
//   - Kein db.delete(), kein globales clear() als Migrationsstrategie
//   - QuickButtons bekommen lokale Zeitstempel (kein Sync, nur Hygiene)

import Dexie, { Table } from "dexie";
import {
  BagTea, Brew, BrewBatch, DrinkEvent, InventoryItem, LooseTea,
  PreparedBrew, QuickButton, Settings
} from "../types";

export class LiquidsDB extends Dexie {
  events!:        Table<DrinkEvent,   string>;
  brews!:         Table<Brew,         string>;
  quickButtons!:  Table<QuickButton,  string>;
  looseTeas!:     Table<LooseTea,     string>;  // Legacy-Store (kein aktiver Sync)
  bagTeas!:       Table<BagTea,       string>;  // Legacy-Store (kein aktiver Sync)
  inventory!:     Table<InventoryItem,string>;  // v0.12+: unified
  settings!:      Table<Settings,     string>;
  preparedBrews!: Table<PreparedBrew, string>;  // v0.15: neue Entität
  brewBatches!:   Table<BrewBatch,    string>;  // v0.15.1: flüssiger Zwischenbestand

  constructor() {
    super("liquids");
    this.version(1).stores({
      events:    "id, time, category, item_id",
      looseTeas: "id, name",
      bagTeas:   "id, name",
      settings:  "key"
    });
    this.version(2).stores({ brews: "id, time, item_id" });
    this.version(3).stores({ quickButtons: "id, state, position" });
    this.version(4).stores({ quickButtons: "id, state, position" });
    this.version(5).stores({ looseTeas: "id, name, label" });
    // v6: unified inventory table + migration
    this.version(6).stores({
      inventory: "id, kind, name, label, brand"
    }).upgrade(async tx => {
      const lts = await tx.table("looseTeas").toArray();
      for (const t of lts) {
        const item: InventoryItem = {
          id:    t.id,
          kind:  "loose_tea",
          name:  t.name,
          label: t.label,
          color: t.farbe ?? "#5B8BD9",
          farbe: t.farbe,
          herkunft: t.herkunft,
          kuerzel:  t.kuerzel,
          preis_pro_100g:   t.preis_pro_100g,
          gramm_pro_liter:  t.gramm_pro_liter,
          bestand_g:        t.bestand_g,
          tassengroesse_ml: t.tassengroesse_ml,
          gebinde_groesse_g: t.gebinde_groesse_g,
          gebinde_anzahl:    t.gebinde_anzahl,
          offen_g:           t.offen_g,
          min_stock: 20,
          min_stock_einheit: "g",
          created_at:  t.created_at,
          updated_at:  t.updated_at,
          user_id:     t.user_id,
          sync_status: t.sync_status as "local" | "dirty" | "synced" | undefined,
          deleted_at:  t.deleted_at
        };
        await tx.table("inventory").put(item);
      }
      const bts = await tx.table("bagTeas").toArray();
      for (const t of bts) {
        const item: InventoryItem = {
          id:    t.id,
          kind:  "bag_tea",
          name:  t.name,
          brand: t.marke,
          color: t.farbe ?? "#c12020",
          farbe: t.farbe,
          kuerzel:          t.kuerzel,
          tassengroesse_ml: t.tassengroesse_ml,
          ml_pro_stueck:    t.tassengroesse_ml,
          preis_pro_packung: t.preis_pro_beutel,
          stueck_pro_packung: 1,
          preis_pro_stueck: t.preis_pro_beutel,
          einheit: "Beutel",
          min_stock: 5,
          min_stock_einheit: "stueck",
          created_at:  t.created_at,
          updated_at:  t.updated_at,
          user_id:     t.user_id,
          sync_status: t.sync_status as "local" | "dirty" | "synced" | undefined,
          deleted_at:  t.deleted_at
        };
        await tx.table("inventory").put(item);
      }
    });
    // v7: PreparedBrews (additiv, nicht-destruktiv)
    this.version(7).stores({
      preparedBrews: "id, status, planned_for_date, inventory_item_id"
    });
    // v8: track_stock-Hygiene + brewBatches-Grundstein (v0.15.1)
    //   - Bestehende inventory-Items mit track_stock=undefined → true setzen
    //   - brewBatches Store anlegen (für v1.1 UI, Datenmodell schon hier)
    this.version(8).stores({
      brewBatches: "id, status, brew_event_id, inventory_item_id"
    }).upgrade(async tx => {
      // track_stock undefined → true für alle inventory-Items
      const items = await tx.table("inventory").toArray();
      for (const item of items) {
        if (item.track_stock === undefined || item.track_stock === null) {
          await tx.table("inventory").update(item.id, { track_stock: true });
        }
      }
    });
    // v9 (stable-hotfix-sync): QuickButtons endgültig aus jeglichem Sync nehmen.
    //   QuickButtons sind gerätelokal. Alt-Datensätze aus früheren Bundles tragen
    //   noch sync_status="dirty"/user_id und teils updated_at=null. Solche Reste
    //   führten zur Supabase-NOT-NULL-Verletzung in quick_buttons.updated_at.
    //   Diese Migration entfernt die Sync-Metadaten dauerhaft und setzt lokale
    //   Zeitstempel defensiv. Es werden KEINE anderen Stores berührt.
    this.version(9).stores({
      quickButtons: "id, state, position"
    }).upgrade(async tx => {
      const now = new Date().toISOString();
      const qbs = await tx.table("quickButtons").toArray();
      for (const qb of qbs) {
        const rec = qb as Record<string, unknown>;
        const updated = (rec.updated_at as string) || (rec.created_at as string) || now;
        const created = (rec.created_at as string) || updated;
        delete rec.sync_status;
        delete rec.user_id;
        delete rec.deleted_at;
        rec.updated_at = updated;
        rec.created_at = created;
        await tx.table("quickButtons").put(rec);
      }
    });
  }
}

export const db = new LiquidsDB();

// ============================================================
// Defensive Sync-Reparatur (stable-hotfix-sync) — idempotent.
// Läuft beim App-Start UND vor jedem Sync. Entfernt alte, kaputte
// QuickButton-Sync-/Outbox-Reste, damit kein Bundle je wieder einen
// quick_buttons-Upsert mit updated_at=null auslöst.
//
// GARANTIE: Es werden ausschließlich QuickButton-bezogene Artefakte
// angefasst. DrinkEvents, Brews, Inventory, Settings, PreparedBrews und
// Stammdaten bleiben unberührt.
// ============================================================
export async function repairLocalSyncState(): Promise<void> {
  // 1) IndexedDB: QuickButtons gerätelokal halten — Sync-Metadaten strippen,
  //    updated_at defensiv = updated_at || created_at || now.
  try {
    const now = nowIso();
    const qbs = await db.quickButtons.toArray();
    for (const qb of qbs) {
      const rec = qb as unknown as Record<string, unknown>;
      const hadSyncMeta = "sync_status" in rec || "user_id" in rec || "deleted_at" in rec;
      const fixedUpdated = (rec.updated_at as string) || (rec.created_at as string) || now;
      const fixedCreated = (rec.created_at as string) || fixedUpdated;
      const needsTime = rec.updated_at !== fixedUpdated || rec.created_at !== fixedCreated;
      if (hadSyncMeta || needsTime) {
        delete rec.sync_status;
        delete rec.user_id;
        delete rec.deleted_at;
        rec.updated_at = fixedUpdated;
        rec.created_at = fixedCreated;
        await db.quickButtons.put(rec as unknown as QuickButton);
      }
    }
  } catch {
    // Reparatur darf App-Start/Sync niemals blockieren.
  }

  // 2) localStorage: alte Pending-/Outbox-/Syncqueue-Jobs eines früheren
  //    Bundles, die auf Quick Buttons zeigen, entfernen. Konservativ — nur
  //    Queue-artige Keys mit QuickButton-Bezug oder kaputte Payloads
  //    (quick_buttons + updated_at:null). Auth-Token/Settings bleiben unberührt.
  try {
    const QB = /quick[\s_:-]?buttons?/i;
    const QUEUE = /(outbox|pending|sync[\s_-]?queue|mutation|dirty)/i;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const val = localStorage.getItem(key) ?? "";
      const valHasQB = QB.test(val);
      const looksQueue = QUEUE.test(key) || QUEUE.test(val);
      const brokenTs = valHasQB && /"updated_at"\s*:\s*null/i.test(val);
      if ((QB.test(key) && looksQueue) || (looksQueue && valHasQB) || brokenTs) {
        toRemove.push(key);
      }
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // ignorieren
  }
}

// ============================================================
// ID-Generator
// ============================================================
export function makeId(prefix: "EV" | "LT" | "BT" | "BR" | "QB" | "IV" | "PB"): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const stamp = String(d.getFullYear()) + pad(d.getMonth() + 1) + pad(d.getDate()) +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
  const rand = pad(Math.floor(Math.random() * 1000000), 6);
  return prefix + "-" + stamp + rand;
}

export function nowIso(): string { return new Date().toISOString(); }

export function stampNew<T extends object>(rec: T, userId = "local"): T {
  const now = nowIso();
  return { ...rec, created_at: now, updated_at: now, user_id: userId, sync_status: "dirty" as const };
}

export function stampUpdate<T extends { user_id?: string }>(rec: T, userId?: string): T {
  return { ...rec, updated_at: nowIso(), user_id: userId ?? rec.user_id ?? "local", sync_status: "dirty" as const };
}

// ============================================================
// Bestandshilfsfunktionen
// ============================================================

export function bestandTotal(item: InventoryItem): number {
  switch (item.kind) {
    case "loose_tea":
    case "coffee_ground":
    case "coffee_bean":
      if (item.gebinde_groesse_g && item.gebinde_groesse_g > 0) {
        return Math.round(((item.gebinde_anzahl ?? 0) * item.gebinde_groesse_g + (item.offen_g ?? 0)) * 10) / 10;
      }
      return item.bestand_g ?? 0;
    case "bag_tea":
    case "coffee_capsule":
    case "pouch":
    case "bottle":
      return Math.round(((item.packung_anzahl ?? 0) * (item.stueck_pro_packung ?? 1) + (item.offen_stueck ?? 0)) * 10) / 10;
    default:
      return item.bestand_stueck ?? item.bestand_g ?? 0;
  }
}

export function preisProStueck(item: InventoryItem): number {
  if (item.preis_pro_stueck) return item.preis_pro_stueck;
  if (item.preis_pro_packung && item.stueck_pro_packung && item.stueck_pro_packung > 0) {
    return Math.round((item.preis_pro_packung / item.stueck_pro_packung) * 10000) / 10000;
  }
  return 0;
}

export function preisProMl(item: InventoryItem): number {
  if (item.kind === "loose_tea" && item.gramm_pro_liter && item.preis_pro_100g) {
    return (item.gramm_pro_liter / 1000) * (item.preis_pro_100g / 100);
  }
  const pps = preisProStueck(item);
  const ml = item.ml_pro_stueck ?? item.tassengroesse_ml ?? 0;
  if (pps > 0 && ml > 0) return pps / ml;
  return 0;
}

export function isLowStock(item: InventoryItem): boolean {
  const min = item.min_stock ?? (item.min_stock_einheit === "stueck" ? 5 : 20);
  const total = bestandTotal(item);
  return total > 0 && total <= min;
}

// ============================================================
// Bestandsabzug — mit track_stock Guard
// ============================================================

/**
 * Zieht Gramm oder Stück vom Bestand ab.
 * WICHTIG: Prüft item.track_stock — wenn false, kein Abzug.
 */
export async function adjustStock(
  itemId: string | null | undefined,
  deltaG: number,
  deltaStueck?: number
): Promise<void> {
  if (!itemId) return;
  const item = await db.inventory.get(itemId);
  if (!item) return;

  // track_stock Guard: wenn explizit false → kein Abzug
  if (item.track_stock === false) return;

  const patch: Partial<InventoryItem> = { updated_at: nowIso(), sync_status: "dirty" };

  if (deltaG && (item.kind === "loose_tea" || item.kind === "coffee_ground" || item.kind === "coffee_bean")) {
    if (item.gebinde_groesse_g && item.gebinde_groesse_g > 0 && deltaG < 0) {
      const r = applyGebindeAbzug(
        { gebinde_groesse_g: item.gebinde_groesse_g, gebinde_anzahl: item.gebinde_anzahl ?? 0, offen_g: item.offen_g ?? 0 },
        deltaG
      );
      Object.assign(patch, r);
    } else {
      patch.bestand_g = Math.max(0, Math.round(((item.bestand_g ?? 0) + deltaG) * 10) / 10);
    }
  }

  if (deltaStueck) {
    const curOffen = item.offen_stueck ?? 0;
    const curPack = item.packung_anzahl ?? 0;
    const spp = item.stueck_pro_packung ?? 1;
    let offen = Math.round((curOffen + deltaStueck) * 10) / 10;
    let packs = curPack;
    while (offen < 0 && packs > 0) { packs--; offen += spp; }
    offen = Math.max(0, offen);
    patch.offen_stueck = offen;
    patch.packung_anzahl = packs;
    patch.bestand_stueck = Math.round((packs * spp + offen) * 10) / 10;
  }

  await db.inventory.update(itemId, patch);
}

/**
 * Legacy-Wrapper: Gramm-Abzug für loose_tea über inventory.
 * track_stock-Guard greift in adjustStock.
 */
export async function adjustLooseStock(teaId: string | null | undefined, deltaG: number): Promise<void> {
  if (!teaId || !deltaG) return;
  const inv = await db.inventory.get(teaId);
  if (inv) {
    await adjustStock(teaId, deltaG);
    return;
  }
  // Fallback: Legacy looseTeas (für sehr alte Einträge ohne inventory-Eintrag)
  const t = await db.looseTeas.get(teaId);
  if (!t) return;
  if (t.gebinde_groesse_g && t.gebinde_groesse_g > 0 && deltaG < 0) {
    const patch = applyGebindeAbzug(
      { gebinde_groesse_g: t.gebinde_groesse_g, gebinde_anzahl: t.gebinde_anzahl ?? 0, offen_g: t.offen_g ?? 0 },
      deltaG
    );
    await db.looseTeas.update(teaId, { ...patch, updated_at: nowIso(), sync_status: "dirty" });
  } else {
    await db.looseTeas.update(teaId, {
      bestand_g: Math.max(0, Math.round((t.bestand_g + deltaG) * 10) / 10),
      updated_at: nowIso(), sync_status: "dirty"
    });
  }
}

export function applyGebindeAbzug(
  t: { gebinde_groesse_g: number; gebinde_anzahl: number; offen_g: number },
  deltaG: number
): { gebinde_anzahl: number; offen_g: number; bestand_g: number } {
  let offen = Math.round((t.offen_g + deltaG) * 10) / 10;
  let anzahl = t.gebinde_anzahl;
  while (offen < 0 && anzahl > 0) { anzahl--; offen = Math.round((offen + t.gebinde_groesse_g) * 10) / 10; }
  offen = Math.max(0, offen);
  return { gebinde_anzahl: anzahl, offen_g: offen, bestand_g: Math.round((anzahl * t.gebinde_groesse_g + offen) * 10) / 10 };
}

export function bestandTotalLegacy(t: { bestand_g: number; gebinde_groesse_g?: number; gebinde_anzahl?: number; offen_g?: number }): number {
  if (t.gebinde_groesse_g && t.gebinde_groesse_g > 0) {
    return Math.round(((t.gebinde_anzahl ?? 0) * t.gebinde_groesse_g + (t.offen_g ?? 0)) * 10) / 10;
  }
  return t.bestand_g;
}

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get("main");
  if (s) return s;
  const fresh: Settings = { key: "main", tagesziel_ml: 2000 };
  await db.settings.put(fresh);
  return fresh;
}

// ============================================================
// Inventory-Helpers (v0.15 — zentrale Quelle)
// ============================================================

/** Gibt alle aktiven inventory-Items einer oder mehrerer Kinds zurück */
export async function getInventoryByKind(...kinds: InventoryItem["kind"][]): Promise<InventoryItem[]> {
  const items = await db.inventory.toArray();
  return items.filter(i => !i.deleted_at && kinds.includes(i.kind));
}

/** Loser-Tee-Preis für ein Volumen */
export function calcLooseTeaCost(item: InventoryItem, volumeMl: number): number {
  if (!item.gramm_pro_liter || !item.preis_pro_100g) return 0;
  const g = item.gramm_pro_liter * (volumeMl / 1000);
  return Math.round(g * (item.preis_pro_100g / 100) * 10000) / 10000;
}

/** Teemenge (g) für ein Volumen */
export function calcLooseTeaGrams(item: InventoryItem, volumeMl: number): number {
  if (!item.gramm_pro_liter) return 0;
  return Math.round(item.gramm_pro_liter * (volumeMl / 1000) * 10) / 10;
}
