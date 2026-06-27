-- Liquids Web v0.15.0 - Additive Migration
-- Keine bestehenden Tabellen werden geloescht oder destruktiv veraendert.
-- Idempotent (IF NOT EXISTS / OR IGNORE).

-- ============================================================
-- 1. prepared_brews: neue Entitaet fuer vorbereitete Bruehungen
-- ============================================================
CREATE TABLE IF NOT EXISTS prepared_brews (
  id                TEXT PRIMARY KEY,
  user_id           UUID NOT NULL REFERENCES auth.users(id),
  inventory_item_id TEXT,
  name_snapshot     TEXT NOT NULL,
  kind_snapshot     TEXT NOT NULL,
  color_snapshot    TEXT NOT NULL DEFAULT '#5B8BD9',
  tea_amount_g      NUMERIC NOT NULL DEFAULT 0,
  volume_ml         NUMERIC NOT NULL DEFAULT 0,
  prepared_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  planned_for_date  DATE NOT NULL,
  planned_for_time  TEXT,
  status            TEXT NOT NULL DEFAULT 'prepared'
                    CHECK (status IN ('prepared','brewed','discarded','cancelled')),
  finalized_at      TIMESTAMPTZ,
  brew_event_id     TEXT,
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ
);

-- RLS aktivieren
ALTER TABLE prepared_brews ENABLE ROW LEVEL SECURITY;

-- Policy: Jeder User sieht und bearbeitet nur seine eigenen Zeilen
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'prepared_brews'
    AND policyname = 'Users own prepared_brews'
  ) THEN
    CREATE POLICY "Users own prepared_brews" ON prepared_brews
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- Index fuer User-Queries
CREATE INDEX IF NOT EXISTS idx_prepared_brews_user_id ON prepared_brews(user_id);
CREATE INDEX IF NOT EXISTS idx_prepared_brews_status ON prepared_brews(user_id, status);

-- ============================================================
-- 2. inventory: track_stock Spalte (additiv)
-- ============================================================
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS track_stock BOOLEAN DEFAULT TRUE;

-- ============================================================
-- 3. quick_buttons: timestamps NOT NULL constraint entfernen
--    (v0.15.0: QuickButtons sind rein lokal, kein Sync mehr)
--    Falls die Spalten created_at/updated_at mit NOT NULL existieren:
-- ============================================================
DO $$
BEGIN
  -- updated_at: NOT NULL constraint droppen falls vorhanden
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'quick_buttons'
    AND column_name = 'updated_at'
    AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE quick_buttons ALTER COLUMN updated_at DROP NOT NULL;
    RAISE NOTICE 'quick_buttons.updated_at: NOT NULL constraint removed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'quick_buttons'
    AND column_name = 'created_at'
    AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE quick_buttons ALTER COLUMN created_at DROP NOT NULL;
    RAISE NOTICE 'quick_buttons.created_at: NOT NULL constraint removed';
  END IF;
END $$;

-- ============================================================
-- Fertig
-- ============================================================
-- HINWEIS: quick_buttons werden ab v0.15.0 nicht mehr synchronisiert.
-- Bestehende Daten in der quick_buttons-Tabelle koennen belassen werden,
-- sie werden vom Client nicht mehr gepusht oder gepullt.
