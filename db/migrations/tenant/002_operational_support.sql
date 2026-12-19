ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS declared_value NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (declared_value >= 0);

ALTER TABLE shipment_events
  ADD COLUMN IF NOT EXISTS actor_name TEXT;

ALTER TABLE manifests
  ADD COLUMN IF NOT EXISTS driver_phone TEXT;

ALTER TABLE delivery_assignments
  ADD COLUMN IF NOT EXISTS rider_name TEXT;

ALTER TABLE riders
  ALTER COLUMN phone DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS riders_name_lower_unique
  ON riders (LOWER(full_name));

CREATE TABLE IF NOT EXISTS waybill_counters (
  calendar_year INTEGER PRIMARY KEY,
  next_value BIGINT NOT NULL DEFAULT 1 CHECK (next_value > 0)
);

CREATE TABLE IF NOT EXISTS manifest_counters (
  calendar_year INTEGER PRIMARY KEY,
  next_value BIGINT NOT NULL DEFAULT 1 CHECK (next_value > 0)
);

CREATE TABLE IF NOT EXISTS module_records (
  id TEXT PRIMARY KEY,
  module_key TEXT NOT NULL,
  name TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  amount_kes NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount_kes >= 0),
  notes TEXT NOT NULL DEFAULT '',
  fields JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS module_records_module_updated_idx
  ON module_records (module_key, updated_at DESC);

CREATE TABLE IF NOT EXISTS workspace_notifications (
  id UUID PRIMARY KEY,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('arrival', 'delay', 'delivery', 'general')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
  recipient_user_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS workspace_notifications_recipient_idx
  ON workspace_notifications (recipient_user_id, created_at DESC);

UPDATE finance_categories
SET category_name = 'Shipment charges'
WHERE category_name = 'Courier charges'
  AND NOT EXISTS (
    SELECT 1 FROM finance_categories WHERE category_name = 'Shipment charges'
  );

INSERT INTO finance_categories (id, category_name, entry_type)
VALUES (
  '00000000-0000-4000-8000-000000000013',
  'Packaging',
  'income'
)
ON CONFLICT (category_name) DO NOTHING;
