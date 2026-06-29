# Changelog

## v0.16.0 (2026-06-29)

### Neue Funktion: Nachkaufen / Inventar-Chargen (Purchase Lots)
- Neue Entitaet `InventoryLot`: ein Einkauf mit Menge, Restmenge, Preis, Quelle, Datum.
- "Nachkaufen"-Button je Artikel in den Vorraeten + Modal (Menge, Preis pro Einheit
  oder Gesamtpreis, Haendler, Kaufdatum, Notiz).
- Ein Nachkauf legt eine neue Charge an und **ueberschreibt den alten Preis nicht**.
  Beim ersten Nachkauf wird der vorhandene Bestand als "Anfangscharge" geseedet.
- **FIFO-Verbrauch**: Verbrauch zieht ueber den zentralen `adjustStock()`-Chokepoint
  die aelteste offene Charge zuerst ab (inkl. ueber Chargengrenzen). Ohne Chargen
  unveraendertes Verhalten (No-Op).
- Vorraete zeigen Gesamtbestand + aktuelle/weitere Chargen aggregiert an.
- Neuer Dexie-Store `inventoryLots` (Schema v10, additiv, geraetelokal).

### Datenbank / Backup
- Backup-Format **v4** mit `inventory_lots` (v2/v3 ohne Lots bleiben importierbar).
- **Bugfix Import-Erkennung**: Web-Backups (v2/v3/v4) wurden faelschlich vom Desktop-
  "Format 2"-Heuristik-Pfad abgefangen, wodurch `inventory`/`inventory_lots` beim
  Import verloren gingen. Jetzt per `format`-Guard korrekt geroutet.

### UI / Material-Pass
- Koerniger Graphit-Hintergrund (Grain) + Glas-/Material-Panels (Dark & Light).
- Farben entschaerft: kein Neon-Mint/SaaS-Blau mehr; Icon-Container neutral,
  Akzent nur als kleiner Glyph-/Kanten-Reflex.
- Dashboard-Kacheln mit weichen, fragmentierten Akzentkanten je Funktionsfamilie
  (Position + Muster unterscheidbar, rot-gruen-sicher).
- Statistik: dramatischer Tagesziel-"Hero-Ring" durch ruhige, schlanke Leiste ersetzt.
- Chart-Fix: Stundenlabels liegen in eigener Achsen-Zeile und verschieben die Balken
  nicht mehr (Plot/Achse strukturell getrennt).

### Bekannte offene Punkte (bewusst spaeter)
- Cloud-Sync fuer `inventory_lots` (aktuell geraetelokal; Aggregat-Bestand synct weiter).
- Per-Charge-Kosten fuer Drinks/Bruehungen (Chargen halten echte Preise bereit).

### Deployment
- Wie bisher: `npm run build`, dann `dist/`-Inhalt per SFTP hochladen
  (erst alten `assets/`-Ordner loeschen).

---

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
