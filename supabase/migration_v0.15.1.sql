-- Liquids Web v0.15.1 - Additive Migration
-- Idempotent: IF NOT EXISTS / DO $$ ... END $$
-- Keine destructive drops.

-- ============================================================
-- 1. prepared_brews (bereits aus v0.15.0 - idempotent)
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

ALTER TABLE prepared_brews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'prepared_brews' AND policyname = 'Users own prepared_brews'
  ) THEN
    CREATE POLICY "Users own prepared_brews" ON prepared_brews
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_prepared_brews_user_id   ON prepared_brews(user_id);
CREATE INDEX IF NOT EXISTS idx_prepared_brews_status     ON prepared_brews(user_id, status);

-- ============================================================
-- 2. inventory: track_stock (additiv)
-- ============================================================
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS track_stock BOOLEAN DEFAULT TRUE;

-- Bestehende Zeilen mit NULL auf TRUE setzen
UPDATE inventory SET track_stock = TRUE WHERE track_stock IS NULL;

-- ============================================================
-- 3. brew_batches (v0.15.1 Grundstein — UI kommt in v1.1)
-- ============================================================
CREATE TABLE IF NOT EXISTS brew_batches (
  id                    TEXT PRIMARY KEY,
  user_id               UUID REFERENCES auth.users(id),
  brew_event_id         TEXT NOT NULL,
  inventory_item_id     TEXT,
  name                  TEXT NOT NULL,
  color                 TEXT,
  brewed_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_volume_ml       NUMERIC NOT NULL DEFAULT 0,
  remaining_volume_ml   NUMERIC NOT NULL DEFAULT 0,
  default_serving_ml    NUMERIC NOT NULL DEFAULT 250,
  container_name        TEXT,
  status                TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','empty','discarded')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at            TIMESTAMPTZ
);

ALTER TABLE brew_batches ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'brew_batches' AND policyname = 'Users own brew_batches'
  ) THEN
    CREATE POLICY "Users own brew_batches" ON brew_batches
      FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_brew_batches_user_id ON brew_batches(user_id);
CREATE INDEX IF NOT EXISTS idx_brew_batches_status  ON brew_batches(user_id, status);

-- ============================================================
-- 4. quick_buttons: NOT NULL Constraints entfernen (falls vorhanden)
--    QuickButtons werden ab v0.15.0 nicht mehr synchronisiert.
-- ============================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'quick_buttons' AND column_name = 'updated_at' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE quick_buttons ALTER COLUMN updated_at DROP NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'quick_buttons' AND column_name = 'created_at' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE quick_buttons ALTER COLUMN created_at DROP NOT NULL;
  END IF;
END $$;

-- ============================================================
-- 5. drink_events: stock_adjustment_mode + brew_batch_id (v0.15.1)
-- ============================================================
ALTER TABLE drink_events ADD COLUMN IF NOT EXISTS stock_adjustment_mode TEXT DEFAULT 'none';
ALTER TABLE drink_events ADD COLUMN IF NOT EXISTS source_type TEXT DEFAULT 'manual';
ALTER TABLE drink_events ADD COLUMN IF NOT EXISTS brew_batch_id TEXT DEFAULT NULL;

-- Bestehende Zeilen: explizit auf "none" setzen (kein Doppelabzug bei alten Events)
UPDATE drink_events SET stock_adjustment_mode = 'none' WHERE stock_adjustment_mode IS NULL;
UPDATE drink_events SET source_type = 'manual' WHERE source_type IS NULL;
