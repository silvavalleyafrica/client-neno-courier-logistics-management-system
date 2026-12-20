ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS default_driver_name TEXT,
  ADD COLUMN IF NOT EXISTS default_driver_phone TEXT;
