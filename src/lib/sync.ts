// Cloud-Sync v0.15.0
//   1. CLAIM: lokale Datensätze (user_id "local") dem eingeloggten User zuordnen
//   2. PUSH:  alles mit sync_status "dirty" per Upsert zu Supabase
//   3. PULL:  Server-Stand holen; pro Datensatz gewinnt das neuere updated_at
//
// v0.15.0 ÄNDERUNGEN:
//   - quick_buttons komplett aus Sync entfernt (gerätelokal)
//   - loose_teas und bag_teas aus aktiver Push/Pull-Liste entfernt
//   - prepared_brews als neue Sync-Tabelle hinzugefügt
//   - Fehler in einer Tabelle blockieren nicht mehr den Sync der anderen
//   - Null-Timestamps werden vor Push automatisch ergänzt (kein NOT NULL Fehler)

import { db, repairLocalSyncState } from "../db/db";
import { supabase } from "./supabase";

export interface SyncResult {
  ok: boolean;
  message: string;
  warnings?: string[];
}

function toUtcIso(localNaive: string | undefined | null): string | null {
  if (!localNaive) return null;
  const d = new Date(localNaive);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function toLocalNaive(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds())
  );
}

function newer(a?: string | null, b?: string | null): boolean {
  return (a ?? "") > (b ?? "");
}

// Aktive Sync-Tabellen v0.15.0
// NICHT enthalten: quick_buttons, loose_teas, bag_teas
const SYNC_TABLES = [
  { store: "events",        remote: "drink_events",   hasTime: true  },
  { store: "brews",         remote: "brew_events",    hasTime: true  },
  { store: "inventory",     remote: "inventory",      hasTime: false },
  { store: "preparedBrews", remote: "prepared_brews", hasTime: false }
] as const;

export async function syncNow(userId: string): Promise<SyncResult> {
  if (!supabase) return { ok: false, message: "Supabase ist nicht konfiguriert." };
  if (!userId || userId === "local") return { ok: false, message: "Bitte zuerst anmelden." };

  let pushed = 0;
  let pulled = 0;
  const warnings: string[] = [];

  try {
    // stable-hotfix-sync: VOR jedem Sync alte, kaputte QuickButton-Sync-/Outbox-Reste
    // bereinigen (Dexie + localStorage), damit kein quick_buttons-Upsert mit
    // updated_at=null mehr entstehen kann. Idempotent, blockiert nie.
    await repairLocalSyncState();

    // Defensiver Guard: quick_buttons darf NIE in der Sync-Liste auftauchen.
    // (SYNC_TABLES enthält bewusst nur drink_events, brew_events, inventory,
    //  prepared_brews — siehe oben.) Falls je etwas Quick-Button-artiges
    //  hineingerät, würde es hier herausgefiltert statt gepusht zu werden.
    const syncTables = SYNC_TABLES.filter(
      (t) => !/quick/i.test(t.store) && !/quick/i.test(t.remote)
    );

    // ---- 1. CLAIM ----
    // Nur aktive Sync-Tabellen claimen (nicht loose_teas, bagTeas, quickButtons)
    for (const t of syncTables) {
      await db.table(t.store)
        .filter((r: { user_id?: string }) => !r.user_id || r.user_id === "local")
        .modify({ user_id: userId, sync_status: "dirty" });
    }
    await db.settings
      .filter((r) => !r.user_id || r.user_id === "local")
      .modify({ user_id: userId, sync_status: "dirty" });

    // QuickButtons werden NICHT geclaimed und NICHT synchronisiert.
    // Sie bleiben gerätelokal und können null/fehlende Timestamps haben –
    // das ist ab v0.15.0 kein Problem mehr.

    // ---- 2. PUSH (SyncMeta-Tabellen) ----
    for (const t of syncTables) {
      try {
        const dirty = await db.table(t.store)
          .filter((r: { sync_status?: string }) => r.sync_status === "dirty")
          .toArray();

        if (dirty.length === 0) continue;

        const now = new Date().toISOString();

        // Lokale Timestamp-Hygiene: fehlende created_at/updated_at persistieren,
        // damit Alt-/Importdaten nach einem Sync nicht dauerhaft dirty bleiben.
        for (const r of dirty) {
          if (!r.created_at || !r.updated_at) {
            await db.table(t.store).update(r.id as string, {
              created_at: r.created_at || now,
              updated_at: r.updated_at || now
            });
            r.created_at = r.created_at || now;
            r.updated_at = r.updated_at || now;
          }
        }

        const payload = dirty.map((r) => {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { sync_status: _ss, ...rest } = r as Record<string, unknown>;
          return {
            ...rest,
            ...(t.hasTime ? { time: toUtcIso(r.time as string) } : {}),
            // Null-Timestamp-Absicherung: kein NOT NULL Fehler möglich
            created_at: (r.created_at as string) || now,
            updated_at: (r.updated_at as string) || now,
            user_id: userId
          };
        });

        const { error } = await supabase
          .from(t.remote)
          .upsert(payload, { onConflict: "id" });

        if (error) {
          warnings.push(t.remote + " Push-Warnung: " + error.message);
          continue; // Nicht abbrechen — andere Tabellen weiter synchronisieren
        }

        // Sync-Status aktualisieren
        for (const r of dirty) {
          const cur = await db.table(t.store).get(r.id as string);
          if (cur && cur.updated_at === r.updated_at && cur.sync_status === "dirty") {
            await db.table(t.store).update(r.id as string, { sync_status: "synced" });
          }
        }
        pushed += dirty.length;
      } catch (tableErr) {
        warnings.push(t.remote + ": " + String(tableErr));
        // Weitermachen mit anderen Tabellen
      }
    }

    // PUSH settings
    try {
      const localSettings = await db.settings.get("main");
      if (localSettings && localSettings.sync_status === "dirty") {
        const { key, ...rest } = localSettings;
        const now = new Date().toISOString();
        const { error } = await supabase.from("settings").upsert({
          ...rest,
          key: "main",
          user_id: userId,
          created_at: localSettings.created_at || now,
          updated_at: localSettings.updated_at || now
        }, { onConflict: "user_id,key" });
        if (error) {
          warnings.push("settings Push-Warnung: " + error.message);
        } else {
          await db.settings.update("main", { sync_status: "synced" });
          pushed += 1;
        }
      }
    } catch (settingsErr) {
      warnings.push("settings: " + String(settingsErr));
    }

    // ---- 3. PULL ----
    for (const t of syncTables) {
      try {
        const { data, error } = await supabase.from(t.remote).select("*");
        if (error) {
          warnings.push(t.remote + " Pull-Warnung: " + error.message);
          continue;
        }
        for (const remote of data ?? []) {
          const local = await db.table(t.store).get(remote.id);
          const localIsDirty = local && local.sync_status === "dirty";
          if (!local || (!localIsDirty && newer(remote.updated_at, local.updated_at))) {
            await db.table(t.store).put({
              ...remote,
              ...(t.hasTime ? { time: toLocalNaive(remote.time) } : {}),
              sync_status: "synced"
            });
            pulled++;
          }
        }
      } catch (tableErr) {
        warnings.push(t.remote + " Pull: " + String(tableErr));
      }
    }

    // PULL settings
    try {
      const { data: remoteSettings, error: sErr } = await supabase
        .from("settings").select("*").eq("key", "main").maybeSingle();
      if (sErr) {
        warnings.push("settings Pull-Warnung: " + sErr.message);
      } else if (remoteSettings) {
        const local = await db.settings.get("main");
        if (!local || newer(remoteSettings.updated_at, local.updated_at)) {
          await db.settings.put({ ...remoteSettings, key: "main", sync_status: "synced" });
          pulled++;
        }
      }
    } catch (settingsErr) {
      warnings.push("settings Pull: " + String(settingsErr));
    }

    // QuickButtons: kein Pull, kein Push — absichtlich ausgelassen.

    const hasWarnings = warnings.length > 0;
    const baseMsg = "Sync erfolgreich: " + pushed + " hochgeladen, " + pulled + " aktualisiert/empfangen.";
    return {
      ok: true,
      message: hasWarnings
        ? baseMsg + " (" + warnings.length + " Warnung" + (warnings.length > 1 ? "en" : "") + ")"
        : baseMsg,
      warnings: hasWarnings ? warnings : undefined
    };

  } catch (e) {
    return {
      ok: false,
      message: "Sync fehlgeschlagen: " + (e instanceof Error ? e.message : String(e))
    };
  }
}

// ---------------- Auto-Sync ----------------
export type SyncState = "idle" | "pending" | "syncing" | "synced" | "error";

type Listener = (state: SyncState, message?: string) => void;
const listeners: Listener[] = [];
let currentUserId: string | null = null;
let debounceTimer: number | undefined;

const DEBOUNCE_MS = 15000;

export function onSyncState(cb: Listener): () => void {
  listeners.push(cb);
  return () => {
    const i = listeners.indexOf(cb);
    if (i >= 0) listeners.splice(i, 1);
  };
}

function emit(state: SyncState, message?: string) {
  for (const cb of listeners) cb(state, message);
}

export function setSyncUser(userId: string | null) {
  currentUserId = userId && userId !== "local" ? userId : null;
  if (!currentUserId) emit("idle");
}

export function notifyChange() {
  if (!currentUserId || !supabase) return;
  emit("pending");
  window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => void autoSyncNow(), DEBOUNCE_MS);
}

export async function autoSyncNow(): Promise<void> {
  if (!currentUserId || !supabase) return;
  if (!navigator.onLine) {
    emit("pending", "Offline – Änderungen werden später synchronisiert");
    return;
  }
  emit("syncing");
  const res = await syncNow(currentUserId);
  emit(res.ok ? "synced" : "error", res.message);
}
