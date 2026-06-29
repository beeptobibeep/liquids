// ============================================================
// Liquids Web – zentrale Typdefinitionen v0.15.0
// ============================================================

export type DrinkCategory =
  | "wasser"
  | "kaffee"
  | "loser_tee"
  | "beuteltee"
  | "sonstiges";

// Alle Inventar-Arten
export type InventoryKind =
  | "loose_tea"      // Loser Tee (Gramm, optional Gebinde)
  | "bag_tea"        // Beuteltee (Packungen mit N Beuteln)
  | "coffee_capsule" // Kaffeekapseln (Packung mit N Kapseln)
  | "coffee_ground"  // Gemahlener Kaffee (Gramm)
  | "coffee_bean"    // Kaffeebohnen (Gramm)
  | "bottle"         // Flaschen/Dosen im Gebinde (Kiste, Sixpack…)
  | "pouch"          // Beutelgetränke (Caprisonne etc.)
  | "other";         // Sonstiges, freie Einheit

// Kategorie → InventoryKind-Mapping für Drink-Events
export const KIND_TO_CATEGORY: Partial<Record<InventoryKind, DrinkCategory>> = {
  loose_tea:      "loser_tee",
  bag_tea:        "beuteltee",
  coffee_capsule: "kaffee",
  coffee_ground:  "kaffee",
  coffee_bean:    "kaffee",
  bottle:         "sonstiges",
  pouch:          "sonstiges",
  other:          "sonstiges"
};

// Anzeigelabels
export const KIND_LABEL: Record<InventoryKind, string> = {
  loose_tea:      "Loser Tee",
  bag_tea:        "Beuteltee",
  coffee_capsule: "Kaffeekapseln",
  coffee_ground:  "Kaffee gemahlen",
  coffee_bean:    "Kaffeebohnen",
  bottle:         "Flaschen / Dosen",
  pouch:          "Beutelgetränke",
  other:          "Sonstiges"
};

export const KIND_ICON: Record<InventoryKind, string> = {
  loose_tea:      "leaf",
  bag_tea:        "bag",
  coffee_capsule: "cup",
  coffee_ground:  "cup",
  coffee_bean:    "cup",
  bottle:         "drop",
  pouch:          "bag",
  other:          "cup"
};

// Sync-Meta (alle persistierten Typen erben das)
export interface SyncMeta {
  created_at?: string;
  updated_at?: string;
  user_id?: string;
  sync_status?: "local" | "dirty" | "synced";
  deleted_at?: string;
}

// ============================================================
// Unified Inventory Item
// ============================================================
export interface InventoryItem extends SyncMeta {
  id: string;
  kind: InventoryKind;
  name: string;
  brand?: string;
  label?: string;
  color: string;
  notes?: string;
  ean?: string;
  purchase_url?: string;

  // --- Bestandsverfolgung ---
  track_stock?: boolean;      // v0.15: false = kein Bestandsabzug

  // --- Bestand ---
  bestand_g?: number;
  bestand_stueck?: number;
  einheit?: string;

  // Gebinde-Modus (loose_tea, bottle)
  gebinde_groesse_g?: number;
  gebinde_anzahl?: number;
  offen_g?: number;

  // Packungsgröße (bag_tea, coffee_capsule, pouch, bottle)
  stueck_pro_packung?: number;
  ml_pro_stueck?: number;
  packung_anzahl?: number;
  offen_stueck?: number;

  // --- Preise ---
  preis_pro_packung?: number;
  preis_pro_100g?: number;
  preis_pro_stueck?: number;
  sonderangebot_preis?: number;

  // --- Aufbrüh-Parameter (Tee) ---
  kuerzel?: string;
  herkunft?: string;
  gramm_pro_liter?: number;
  tassengroesse_ml?: number;

  // --- Kaffee-Parameter ---
  kaffee_subtyp?: "capsule" | "ground" | "bean";
  g_pro_kanne?: number;
  ml_pro_kanne?: number;
  maschinen_watt?: number;
  brew_time_min?: number;
  mahlgrad?: string;

  // --- Nährwerte (pro 100 ml) ---
  kcal_per_100ml?: number;
  caffeine_mg_per_100ml?: number;
  sugar_g_per_100ml?: number;
  fat_g_per_100ml?: number;
  protein_g_per_100ml?: number;

  // --- Nachbestellung ---
  min_stock?: number;
  min_stock_einheit?: "g" | "stueck";

  // --- Darstellung (Abwärtskompatibilität) ---
  farbe?: string;
}

// ============================================================
// Inventory Lots / Einkaufs-Chargen (v0.16 — Nachkaufen ohne Preisverlust)
// Ein Lot ist EIN Einkauf eines Artikels mit eigener Menge, Restmenge, Preis,
// Quelle und Datum. Verbrauch läuft FIFO gegen die Lots (älteste offene zuerst).
//
// Hinweis: Store ist v1 GERÄTELOKAL (kein Sync — analog brewBatches). Der
// aggregierte Item-Bestand synct weiterhin; nur die Charge-/Preishistorie ist
// vorerst lokal. TODO: remote-Tabelle `inventory_lots` + SYNC_TABLES ergänzen.
// ============================================================
export type InventoryLotUnit = "g" | "stueck";
export type InventoryLotStatus = "open" | "empty";

export interface InventoryLot {
  id: string;                    // "LOT-…"
  item_id: string;               // FK → InventoryItem.id

  // Kanonische Verbrauchseinheit — FIFO rechnet hierauf
  unit: InventoryLotUnit;        // "g" (Gewicht-Kinds) | "stueck" (Stück-Kinds)
  qty: number;                   // gekaufte Menge in `unit`
  qty_remaining: number;         // Restmenge in `unit`
  unit_price_eur: number;        // Preis pro `unit` (intern; für künftige per-Charge-Kosten)

  // Einkaufstreue Anzeige (z.B. "Dose"), unabhängig von späteren Item-Änderungen
  purchase_qty: number;          // z.B. 20
  purchase_unit: string;         // z.B. "Dose"
  purchase_unit_price: number;   // z.B. 5.77 (pro purchase_unit)
  total_price_eur: number;       // z.B. 115.40

  vendor?: string;               // Händler / Quelle (optional)
  purchased_at: string;          // YYYY-MM-DD (Default heute)
  note?: string;
  is_initial?: boolean;          // true = aus Altbestand geseedete Anfangscharge
  status: InventoryLotStatus;

  // Lokale Zeitstempel (kein Sync v1)
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

// ============================================================
// Drink Events
// ============================================================
export interface DrinkEvent extends SyncMeta {
  id: string;
  time: string;
  category: DrinkCategory;
  name: string;
  item_id: string | null;
  volume_ml: number;
  cost_eur: number;
  color: string;
  tea_amount_g?: number;
  inventory_consumed?: number;
  kcal?: number;
  note?: string;
  // v0.15.1: Bestandsabzug-Steuerung
  // Default "none" — DrinkEvents reduzieren NICHT automatisch trockenen Bestand.
  // "deduct_inventory" nur setzen wenn Trinken direkt aus trockenem Bestand (kein BrewEvent vorher).
  stock_adjustment_mode?: "none" | "deduct_inventory";
  // v0.15.1: Quelle des Trinkens (Grundstein für BrewBatch in v1.1)
  source_type?: "manual" | "brew_batch";
  brew_batch_id?: string | null;
}

export interface Brew extends SyncMeta {
  id: string;
  time: string;
  category: "bruehung";
  name: string;
  item_id: string | null;
  volume_ml: number;
  tea_amount_g: number;
  water_temp_c: number;
  steep_time_s: number;
  steep_time: string;
  cost_eur: number;
  color: string;
  note?: string;
}

// ============================================================
// Prepared Brews (v0.15 — neue Entität)
// ============================================================
export type PreparedBrewStatus = "prepared" | "brewed" | "discarded" | "cancelled";

export interface PreparedBrew extends SyncMeta {
  id: string;
  inventory_item_id: string | null;

  // Snapshots (Schutz gegen späteres Archivieren/Löschen des Items)
  name_snapshot: string;
  kind_snapshot: InventoryKind;
  color_snapshot: string;

  // Brühparameter
  tea_amount_g: number;
  volume_ml: number;

  // Planung
  prepared_at: string;      // Zeitpunkt der Planung (ISO local naive)
  planned_for_date: string; // YYYY-MM-DD
  planned_for_time?: string; // HH:MM (optional)

  // Status
  status: PreparedBrewStatus;
  finalized_at?: string;
  brew_event_id?: string;   // gesetzt wenn status = "brewed"

  // Meta
  note?: string;
}

// ============================================================
// BrewBatch (v0.15.1 — flüssiger Zwischenbestand)
// Beschreibt fertig gebrühten Tee in einer Flasche/Kanne.
// Beim Trinken daraus entsteht DrinkEvent + Reduktion remaining_volume_ml.
// Der trockene Inventory-Bestand wird dabei NICHT erneut reduziert.
// ============================================================
export type BrewBatchStatus = "active" | "empty" | "discarded";

export interface BrewBatch {
  id: string;
  user_id?: string;

  brew_event_id: string;         // Verknüpfung zur Brühung
  inventory_item_id?: string;    // Verknüpfung zum Inventory-Item

  name: string;
  color?: string;

  brewed_at: string;             // ISO local naive

  total_volume_ml: number;
  remaining_volume_ml: number;

  default_serving_ml: number;   // Default 250 ml

  container_name?: string;       // z.B. "Thermosflasche", "Klean Kanteen"
  status: BrewBatchStatus;

  created_at: string;
  updated_at: string;
  dirty?: boolean;
  deleted_at?: string | null;
}

export interface Settings extends SyncMeta {
  key: string;
  tagesziel_ml: number;
  theme?: "dark" | "light" | "system";
  default_cup_ml?: number;
  // Legacy-Kaffee-Felder
  coffee_name?: string;
  coffee_volume_ml?: number;
  coffee_cost_eur?: number;
  coffee_color?: string;
  coffee_subs?: Record<CoffeeSub, CoffeeSubConfig>;
}

// Kaffee-Subtypen (Legacy – bleibt für Shortcuts)
export type CoffeeSub = "jura_buero" | "nespresso" | "auswaerts";
export const COFFEE_SUB_LABEL: Record<CoffeeSub, string> = {
  jura_buero: "Jura Büro",
  nespresso:  "Nespresso",
  auswaerts:  "Auswärts"
};

export interface CoffeeSubConfig {
  name: string;
  volume_ml: number;
  cost_eur: number;
  color: string;
}

// Shortcuts — ausschließlich gerätelokal ab v0.15
export interface QuickButton {
  id: string;
  source_type: "tea" | "category" | "sonstiges" | "inventory";
  category: DrinkCategory;
  item_id: string | null;
  coffee_sub?: CoffeeSub;
  volume_ml?: number;
  sonstiges_name?: string;
  custom_label: string;
  custom_sub: string;
  state: "active" | "archived";
  position: number;
  // Lokale Zeitstempel (kein Sync, aber sauber)
  created_at?: string;
  updated_at?: string;
}

// Display-Helpers
export const CATEGORY_LABEL: Record<DrinkCategory, string> = {
  wasser:    "Wasser",
  kaffee:    "Kaffee",
  loser_tee: "Loser Tee",
  beuteltee: "Beuteltee",
  sonstiges: "Sonstiges"
};

export const CATEGORY_ICON: Record<DrinkCategory, string> = {
  wasser:    "drop",
  kaffee:    "cup",
  loser_tee: "leaf",
  beuteltee: "bag",
  sonstiges: "cup"
};

// Legacy-Typen — nur noch für DB-Store-Kompatibilität, keine aktive Nutzung
export interface LooseTea extends SyncMeta {
  id: string;
  name: string;
  label?: string;
  herkunft: string;
  kuerzel: string;
  preis_pro_100g: number;
  gramm_pro_liter: number;
  bestand_g: number;
  tassengroesse_ml: number;
  farbe: string;
  gebinde_groesse_g?: number;
  gebinde_anzahl?: number;
  offen_g?: number;
}

export interface BagTea extends SyncMeta {
  id: string;
  name: string;
  marke: string;
  kuerzel: string;
  preis_pro_beutel: number;
  tassengroesse_ml: number;
  farbe: string;
}
