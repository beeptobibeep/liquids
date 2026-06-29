// Import & Export v0.15.0
// Unterstützte Formate:
//   1. liquids_events_v1.json  – Event-Protokoll der Desktop-Version
//   2. liquids_data.json       – Komplettdaten der Desktop-Version
//   3. liquids_web_backup_v1   – Web-App-Backup (legacy, < v0.13)
//   4. liquids_web_backup_v2   – Web-App-Backup (v0.13+)
//   5. liquids_web_backup_v3   – Web-App-Backup (v0.15+, enthält prepared_brews)
//   6. liquids_web_backup_v4   – Web-App-Backup (v0.16+, enthält inventory_lots)
//
// v0.15.0: prepared_brews in Export/Import ergänzt.
//          loose_teas/bag_teas werden beim Import noch geschrieben (Kompatibilität),
//          aber nicht mehr als aktive Datenquellen der App genutzt.
// v0.16:   inventory_lots (Einkaufs-Chargen) in Export/Import ergänzt. Export ist jetzt
//          v4; v2/v3 ohne Lots bleiben voll importierbar. inventoryLots sind gerätelokal
//          (kein Cloud-Sync — siehe SYNC_TABLES-TODO).

import { db, getSettings, nowIso } from "./db";
import { notifyChange } from "../lib/sync";
import { BagTea, Brew, DrinkEvent, InventoryItem, InventoryLot, LooseTea, PreparedBrew, QuickButton } from "../types";

export interface ImportResult {
  ok: boolean;
  message: string;
}

// Desktop-Format Mapper
function mapLooseTea(t: Record<string, unknown>): LooseTea {
  return {
    id: String(t.id),
    name: String(t.name ?? ""),
    herkunft: String(t.origin ?? ""),
    kuerzel: String(t.short ?? ""),
    preis_pro_100g: Number(t.price_per_100g ?? 0),
    gramm_pro_liter: Number(t.grams_per_liter ?? 12),
    bestand_g: Number(t.stock_g ?? 0),
    tassengroesse_ml: Number(t.default_cup_ml ?? 250),
    farbe: String(t.color ?? "#5B8BD9")
  };
}

function mapBagTea(t: Record<string, unknown>): BagTea {
  return {
    id: String(t.id),
    name: String(t.name ?? ""),
    marke: String(t.brand ?? ""),
    kuerzel: String(t.short ?? ""),
    preis_pro_beutel: Number(t.price_per_bag ?? 0),
    tassengroesse_ml: Number(t.default_cup_ml ?? 250),
    farbe: String(t.color ?? "#c12020")
  };
}

export async function importJsonFile(file: File): Promise<ImportResult> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return { ok: false, message: "Datei ist kein gültiges JSON." };
  }
  if (typeof data !== "object" || data === null) {
    return { ok: false, message: "Unerwartetes Dateiformat." };
  }
  const obj = data as Record<string, unknown>;

  // Web-App-Backups tragen ein explizites `format`-Feld. Die heuristische Desktop-Format-2-
  // Erkennung (nur Array-Felder) darf diese NICHT abfangen — sonst landet ein Web-Backup
  // im Desktop-Pfad und `inventory`/`inventory_lots` gehen verloren. Daher Guard.
  const fmt = typeof obj.format === "string" ? obj.format : "";
  const isWebBackup = fmt.startsWith("liquids_web_backup");

  // ---- Format 1: Event-Protokoll ----
  if (obj.format === "liquids_events_v1" && Array.isArray(obj.events)) {
    const events = (obj.events as DrinkEvent[]).filter(
      (e) => typeof e.id === "string" && typeof e.time === "string"
    );
    await db.events.bulkPut(events);
    return { ok: true, message: events.length + " Einträge importiert." };
  }

  // ---- Format 2: Desktop liquids_data.json (nur wenn KEIN Web-Backup) ----
  if (!isWebBackup && (Array.isArray(obj.loose_teas) || Array.isArray(obj.bag_teas) || Array.isArray(obj.brews))) {
    const loose  = (Array.isArray(obj.loose_teas) ? obj.loose_teas : []).map((t) => mapLooseTea(t as Record<string, unknown>));
    const bags   = (Array.isArray(obj.bag_teas)   ? obj.bag_teas   : []).map((t) => mapBagTea(t as Record<string, unknown>));
    const events = (Array.isArray(obj.events) ? obj.events : []) as DrinkEvent[];
    const brews  = (Array.isArray(obj.brews)  ? obj.brews  : []) as Brew[];
    const qbs = (Array.isArray(obj.quick_buttons) ? obj.quick_buttons : []).map((q, i) => {
      const r = q as Record<string, unknown>;
      return {
        id: String(r.id),
        source_type: r.source_type === "tea" ? "tea" : "category",
        category: String(r.category ?? "wasser"),
        item_id: (r.item_id as string) ?? null,
        custom_label: String(r.custom_label ?? ""),
        custom_sub: String(r.custom_sub ?? ""),
        state: r.state === "archived" ? "archived" : "active",
        position: i
      } as QuickButton;
    });

    const now = nowIso();

    // Loose Teas → InventoryItems (additiv, nicht überschreiben wenn schon vorhanden)
    const looseInvItems: InventoryItem[] = loose.map(t => ({
      id: t.id,
      kind: "loose_tea" as const,
      name: t.name,
      color: t.farbe ?? "#5B8BD9",
      farbe: t.farbe,
      herkunft: t.herkunft,
      kuerzel: t.kuerzel,
      preis_pro_100g: t.preis_pro_100g,
      gramm_pro_liter: t.gramm_pro_liter,
      bestand_g: t.bestand_g,
      tassengroesse_ml: t.tassengroesse_ml,
      track_stock: true,
      created_at: now,
      updated_at: now,
      user_id: "local",
      sync_status: "dirty" as const
    }));

    // Bag Teas → InventoryItems
    const bagInvItems: InventoryItem[] = bags.map(t => ({
      id: t.id,
      kind: "bag_tea" as const,
      name: t.name,
      brand: t.marke,
      color: t.farbe ?? "#c12020",
      farbe: t.farbe,
      kuerzel: t.kuerzel,
      preis_pro_stueck: t.preis_pro_beutel,
      preis_pro_packung: t.preis_pro_beutel,
      stueck_pro_packung: 1,
      ml_pro_stueck: t.tassengroesse_ml,
      tassengroesse_ml: t.tassengroesse_ml,
      einheit: "Beutel",
      track_stock: true,
      created_at: now,
      updated_at: now,
      user_id: "local",
      sync_status: "dirty" as const
    }));

    await db.transaction("rw", [db.events, db.brews, db.looseTeas, db.bagTeas, db.settings, db.quickButtons, db.inventory], async () => {
      await db.looseTeas.bulkPut(loose);
      await db.bagTeas.bulkPut(bags);
      await db.events.bulkPut(events.filter((e) => typeof e.id === "string"));
      await db.brews.bulkPut(brews.filter((b) => typeof b.id === "string"));
      await db.quickButtons.bulkPut(qbs.filter((q) => typeof q.id === "string"));

      // InventoryItems: nur anlegen wenn noch nicht vorhanden (no-overwrite)
      for (const item of [...looseInvItems, ...bagInvItems]) {
        const existing = await db.inventory.get(item.id);
        if (!existing) {
          await db.inventory.put(item);
        }
      }

      const ds = obj.settings as Record<string, unknown> | undefined;
      if (ds) {
        const cur = await getSettings();
        await db.settings.put({
          ...cur,
          default_cup_ml: Number(ds.default_cup_ml ?? cur.default_cup_ml ?? 250),
          coffee_name: String(ds.coffee_name ?? cur.coffee_name ?? "Kaffee"),
          coffee_volume_ml: Number(ds.coffee_volume_ml ?? cur.coffee_volume_ml ?? 155),
          coffee_cost_eur: Number(ds.coffee_cost_eur ?? cur.coffee_cost_eur ?? 0.25),
          coffee_color: String(ds.coffee_color ?? cur.coffee_color ?? "#8B5E3C")
        });
      }
    });

    const invCreated = looseInvItems.length + bagInvItems.length;
    return {
      ok: true,
      message: "Desktop-Daten importiert: " +
        loose.length + " Tees, " + bags.length + " Beuteltees, " +
        events.length + " Eintraege, " + brews.length + " Bruehungen" +
        (invCreated > 0 ? " (" + invCreated + " als Inventory-Artikel angelegt)" : "") + "."
    };
  }

  // ---- Format 3: Web-Backup v1 (legacy < v0.13) ----
  if (obj.format === "liquids_web_backup_v1") {
    const ev = Array.isArray(obj.events)    ? (obj.events    as DrinkEvent[]) : [];
    const br = Array.isArray(obj.brews)     ? (obj.brews     as Brew[])       : [];
    const lt = Array.isArray(obj.loose_teas)? (obj.loose_teas as LooseTea[])  : [];
    const bt = Array.isArray(obj.bag_teas)  ? (obj.bag_teas  as BagTea[])     : [];

    const now = nowIso();
    const looseInvV1: InventoryItem[] = lt.map(t => ({
      id: t.id,
      kind: "loose_tea" as const,
      name: t.name,
      color: t.farbe ?? "#5B8BD9",
      farbe: t.farbe,
      herkunft: t.herkunft,
      kuerzel: t.kuerzel,
      preis_pro_100g: t.preis_pro_100g,
      gramm_pro_liter: t.gramm_pro_liter,
      bestand_g: t.bestand_g,
      tassengroesse_ml: t.tassengroesse_ml,
      track_stock: true,
      created_at: (t as unknown as Record<string, unknown>).created_at as string ?? now,
      updated_at: now,
      user_id: "local",
      sync_status: "dirty" as const
    }));
    const bagInvV1: InventoryItem[] = bt.map(t => ({
      id: t.id,
      kind: "bag_tea" as const,
      name: t.name,
      brand: t.marke,
      color: t.farbe ?? "#c12020",
      farbe: t.farbe,
      kuerzel: t.kuerzel,
      preis_pro_stueck: t.preis_pro_beutel,
      preis_pro_packung: t.preis_pro_beutel,
      stueck_pro_packung: 1,
      tassengroesse_ml: t.tassengroesse_ml,
      track_stock: true,
      created_at: (t as unknown as Record<string, unknown>).created_at as string ?? now,
      updated_at: now,
      user_id: "local",
      sync_status: "dirty" as const
    }));

    await db.transaction("rw", [db.events, db.brews, db.looseTeas, db.bagTeas, db.inventory], async () => {
      await db.events.bulkPut(ev);
      await db.brews.bulkPut(br);
      await db.looseTeas.bulkPut(lt);
      await db.bagTeas.bulkPut(bt);
      for (const item of [...looseInvV1, ...bagInvV1]) {
        const existing = await db.inventory.get(item.id);
        if (!existing) await db.inventory.put(item);
      }
    });
    const invCreated = looseInvV1.length + bagInvV1.length;
    return {
      ok: true,
      message: "Backup v1 importiert: " + ev.length + " Eintraege, " + br.length + " Bruehungen, " +
        lt.length + " lose Tees, " + bt.length + " Beuteltees" +
        (invCreated > 0 ? " (" + invCreated + " als Inventory angelegt)" : "") + "."
    };
  }

  // ---- Format 4/5/6: Web-Backup v2/v3/v4 ----
  // v4 (v0.16) ergänzt inventory_lots (Einkaufs-Chargen). Ältere Backups ohne
  // inventory_lots bleiben voll importierbar (Feld fehlt → leeres Array).
  if (obj.format === "liquids_web_backup_v2" || obj.format === "liquids_web_backup_v3" || obj.format === "liquids_web_backup_v4") {
    const ev  = Array.isArray(obj.events)         ? (obj.events         as DrinkEvent[])    : [];
    const br  = Array.isArray(obj.brews)          ? (obj.brews          as Brew[])           : [];
    const lt  = Array.isArray(obj.loose_teas)     ? (obj.loose_teas     as LooseTea[])      : [];
    const bt  = Array.isArray(obj.bag_teas)       ? (obj.bag_teas       as BagTea[])        : [];
    const inv = Array.isArray(obj.inventory)      ? (obj.inventory      as InventoryItem[]) : [];
    const lots = Array.isArray(obj.inventory_lots) ? (obj.inventory_lots as InventoryLot[]) : [];
    const qbs = Array.isArray(obj.quick_buttons)  ? (obj.quick_buttons  as QuickButton[])   : [];
    const pbs = Array.isArray(obj.prepared_brews) ? (obj.prepared_brews as PreparedBrew[])  : [];
    const settings = obj.settings as Record<string, unknown> | undefined;

    const now = nowIso();

    function restoreRecord<T extends { id: string; created_at?: string; updated_at?: string; user_id?: string; sync_status?: string }>(x: T): T {
      return {
        ...x,
        user_id:     "local",
        sync_status: "dirty" as const,
        created_at:  x.created_at ?? now,
        updated_at:  x.updated_at ?? now
      };
    }

    const stampRestore = <T extends { id: string; created_at?: string; updated_at?: string; user_id?: string; sync_status?: string }>(arr: T[]): T[] =>
      arr.filter((x) => typeof x.id === "string").map(restoreRecord);

    const invIds = new Set(inv.map((i) => i.id));
    let orphanCount = 0;
    const safeEvents = ev.filter((e) => {
      if (typeof e.id !== "string") return false;
      if (e.item_id && !invIds.has(e.item_id)) {
        orphanCount++;
      }
      return true;
    });

    // inventoryLots sind gerätelokal (kein Sync v1) → ohne sync_status restaurieren,
    // Aggregat-Bestand kommt aus `inventory` desselben Backups → konsistent by design.
    const safeLots = lots.filter((l) => typeof l.id === "string" && typeof l.item_id === "string");

    await db.transaction("rw",
      [db.events, db.brews, db.looseTeas, db.bagTeas, db.inventory, db.inventoryLots, db.quickButtons, db.settings, db.preparedBrews],
      async () => {
        await db.events.bulkPut(stampRestore(safeEvents));
        await db.brews.bulkPut(stampRestore(br.filter((b) => typeof b.id === "string")));
        // Legacy-Stores: schreiben für Kompatibilität, aber nicht mehr aktiv genutzt
        await db.looseTeas.bulkPut(lt.filter((t) => typeof t.id === "string"));
        await db.bagTeas.bulkPut(bt.filter((t) => typeof t.id === "string"));
        await db.inventory.bulkPut(stampRestore(inv.filter((i) => typeof i.id === "string")));
        // Einkaufs-Chargen (v4) — gerätelokal, bulkPut (overwrite by id, wie übrige Stores)
        if (safeLots.length > 0) {
          await db.inventoryLots.bulkPut(safeLots);
        }
        // QuickButtons: lokal, ohne sync_status
        await db.quickButtons.bulkPut(qbs.filter((q) => typeof q.id === "string"));
        // PreparedBrews (v3)
        if (pbs.length > 0) {
          await db.preparedBrews.bulkPut(stampRestore(pbs.filter((p) => typeof p.id === "string")));
        }
        if (settings) {
          const cur = await getSettings();
          await db.settings.put({ ...cur, ...(settings as object) });
        }
      }
    );

    notifyChange();

    const orphanMsg = orphanCount > 0 ? " (" + orphanCount + " Events mit verwaister item_id toleriert)" : "";
    const pbMsg = pbs.length > 0 ? ", " + pbs.length + " Geplante Brühungen" : "";
    const lotMsg = safeLots.length > 0 ? ", " + safeLots.length + " Chargen" : "";
    return {
      ok: true,
      message: "Backup importiert: " + safeEvents.length + " Einträge, " + br.length + " Brühungen, " +
        inv.length + " Artikel" + lotMsg + ", " + qbs.length + " Shortcuts" + pbMsg + "." + orphanMsg
    };
  }

  return {
    ok: false,
    message: "Format nicht erkannt. Unterstützt: liquids_events_v1, liquids_data.json (Desktop), liquids_web_backup_v1/v2/v3."
  };
}

export async function exportEvents(): Promise<string> {
  const events = (await db.events.orderBy("time").toArray()).filter((e) => !e.deleted_at);
  return JSON.stringify({ format: "liquids_events_v1", events }, null, 2);
}

export async function exportBackup(): Promise<string> {
  const [events, brews, loose, bags, inventory, inventoryLots, quickButtons, preparedBrews, settings] = await Promise.all([
    db.events.orderBy("time").toArray(),
    db.brews.orderBy("time").toArray(),
    db.looseTeas.toArray(),
    db.bagTeas.toArray(),
    db.inventory.toArray(),
    db.inventoryLots.toArray(),
    db.quickButtons.orderBy("position").toArray(),
    db.preparedBrews.toArray(),
    db.settings.get("main")
  ]);
  return JSON.stringify(
    {
      // v4 (v0.16): zusätzlich inventory_lots (Einkaufs-Chargen).
      format: "liquids_web_backup_v4",
      exported: new Date().toISOString(),
      events,
      brews,
      loose_teas: loose,
      bag_teas: bags,
      inventory,
      inventory_lots: inventoryLots,
      quick_buttons: quickButtons,
      prepared_brews: preparedBrews,
      settings: settings ?? null
    },
    null,
    2
  );
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
