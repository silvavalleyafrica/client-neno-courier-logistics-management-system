ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS driver_employee_id TEXT
  REFERENCES module_records(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS vehicles_driver_employee_idx
  ON vehicles (driver_employee_id);
