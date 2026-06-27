# Changelog

## v0.15.0 (2026-06-18)

### Kritischer Bugfix
- **QuickButtons komplett aus Supabase-Sync entfernt** — behebt den Fehler
  `null value in column "updated_at" of relation "quick_buttons" violates not-null constraint`
  beim Umsortieren von Shortcuts auf iPhone. QuickButtons sind ab sofort
  ausschliesslich geraetelokal (kein Push, kein Pull).

### Neue Funktion: Vorbereitete Bruehungen (PreparedBrews)
- Neue Entitaet `PreparedBrew` mit Status-Machine: `prepared` → `brewed` / `discarded` / `cancelled`
- Dashboard-Sektion zeigt offene vorbereitete Bruehungen mit Aktionsbuttons
- Button "Bruehung vorbereiten" im Bruehprotokoll und Dashboard
- Finalisierung: "Jetzt brauen" erstellt einen brew_event + zieht Bestand ab
- Verwerfen: kein Bestandsabzug, Status wird auf `discarded` gesetzt
- Abbrechen: kein Bestandsabzug, Status `cancelled`
- Sync via prepared_brews-Tabelle in Supabase (neue Migration erforderlich)

### Architektur: Inventory-only
- `AddDrinkModal`, `AddBrewModal`, `QuickButtons`, `ShortcutModal` verwenden
  ausschliesslich `db.inventory` (kein Zugriff mehr auf looseTeas / bagTeas)
- `looseTeas` und `bagTeas` Dexie-Stores bleiben erhalten (kein Datenverlust),
  werden aber nicht mehr als aktive Datenquelle verwendet
- `track_stock` Boolean auf `InventoryItem`: steuert ob Bestandsabzug bei Bruehungen stattfindet

### Datenbank
- Backup-Format v3 mit `prepared_brews` (v2-Import bleibt kompatibel)
- Supabase-Migration: `supabase/migration_v0.15.0.sql` ausfuehren

### Deployment
- Wie bisher: `npm run build`, dann `dist/`-Inhalt per SFTP hochladen
  (erst alten `assets/`-Ordner loeschen)

---

## v0.14.3 (2026-06-18)
- Sync-Fehler bei leerem `updated_at` in quick_buttons abgefangen

## v0.14.2.1 (frueher)
- Backup-Format v2, Inventory-Sync, diverse Bugfixes
