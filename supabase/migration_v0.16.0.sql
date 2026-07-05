-- Liquids Web v0.16.0 - Additive Migration
-- iOS-Shortcut "Sunflower" (Trinken + Bruehen v0)
-- Idempotent, wiederholbar. Keine destructive drops.

-- ============================================================
-- 1. prepared_brews: due_at, duration_seconds, source (additiv)
--    Traegt den Ziehzeit-Kontext einer per iOS-Shortcut gestarteten
--    Bruehung.
-- ============================================================
ALTER TABLE prepared_brews ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;
ALTER TABLE prepared_brews ADD COLUMN IF NOT EXISTS duration_seconds INTEGER;
ALTER TABLE prepared_brews ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual';

UPDATE prepared_brews SET source = 'manual' WHERE source IS NULL;

-- ============================================================
-- 2. prepared_brews.status: neuer Wert 'brewing' (additiv zum CHECK)
--    Unterscheidet "jetzt sofort gestartet" (iOS-Shortcut, status='brewing')
--    von "fuer spaeter geplant" (App, status='prepared'). Bestehende Werte
--    und Uebergaenge (prepared -> brewed/discarded/cancelled) bleiben
--    unveraendert gueltig - rein additive Erweiterung der erlaubten Werte.
--
--    Bewusst geprueft: src/views/Dashboard.tsx filtert seine "geplante
--    Bruehungen"-Karte explizit auf status === 'prepared'. 'brewing'-Zeilen
--    tauchen dort NICHT auf - das ist gewollt, damit Shortcut-Sofort-
--    Bruehungen nicht die Planungsliste verstopfen. Kein bestehender
--    Code liest oder schreibt 'brewing', daher keine Breaking Change.
-- ============================================================
ALTER TABLE prepared_brews DROP CONSTRAINT IF EXISTS prepared_brews_status_check;
ALTER TABLE prepared_brews ADD CONSTRAINT prepared_brews_status_check
  CHECK (status IN ('prepared','brewing','brewed','discarded','cancelled'));
