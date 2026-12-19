CREATE TABLE IF NOT EXISTS stations (
  id UUID PRIMARY KEY,
  station_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  town TEXT NOT NULL,
  county TEXT,
  address TEXT,
  contact_phone TEXT,
  contact_email TEXT,
  manager_name TEXT,
  capacity INTEGER NOT NULL DEFAULT 50 CHECK (capacity > 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'busy', 'closed')),
  operating_hours TEXT,
  mpesa_till_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  registration TEXT PRIMARY KEY,
  route_group TEXT NOT NULL DEFAULT 'Kenya network',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'busy', 'maintenance', 'retired')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS station_staff (
  id UUID PRIMARY KEY,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  platform_user_id UUID NOT NULL,
  job_title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_id, platform_user_id)
);

CREATE TABLE IF NOT EXISTS riders (
  id UUID PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  national_id_last4 CHAR(4),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY,
  waybill_no TEXT NOT NULL UNIQUE,
  sender_name TEXT NOT NULL,
  sender_phone TEXT,
  sender_email TEXT,
  sender_address TEXT,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT,
  recipient_email TEXT,
  delivery_address TEXT,
  origin_station_id UUID NOT NULL REFERENCES stations(id),
  destination_station_id UUID NOT NULL REFERENCES stations(id),
  service_type TEXT NOT NULL DEFAULT 'Standard',
  status TEXT NOT NULL DEFAULT 'Booked'
    CHECK (status IN ('Booked', 'Received', 'Processing', 'Sorted', 'Ready for dispatch', 'Dispatched', 'In transit', 'Arrived at destination station', 'Awaiting collection', 'At pickup station', 'Out for delivery', 'Delivered', 'Delivery attempted', 'Delayed', 'On hold', 'Returned', 'Cancelled', 'Lost', 'Damaged')),
  description TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  weight_kg NUMERIC(10, 3) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  dimensions TEXT,
  delivery_method TEXT NOT NULL DEFAULT 'Station pickup'
    CHECK (delivery_method IN ('Station pickup', 'Home delivery')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expected_delivery_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  shipping_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_charges >= 0),
  additional_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  tax NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'Awaiting payment'
    CHECK (payment_status IN ('Paid — manually recorded', 'Awaiting payment', 'Pay on collection')),
  internal_notes TEXT,
  created_by_user_id UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS shipments_status_created_idx
  ON shipments (status, created_at DESC);

CREATE INDEX IF NOT EXISTS shipments_origin_destination_idx
  ON shipments (origin_station_id, destination_station_id, created_at DESC);

CREATE TABLE IF NOT EXISTS shipment_events (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  detail TEXT NOT NULL,
  location TEXT NOT NULL,
  actor_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS shipment_events_tracking_idx
  ON shipment_events (shipment_id, created_at DESC);

CREATE TABLE IF NOT EXISTS manifests (
  id UUID PRIMARY KEY,
  manifest_number TEXT NOT NULL UNIQUE,
  destination_station_id UUID NOT NULL REFERENCES stations(id),
  vehicle_registration TEXT REFERENCES vehicles(registration),
  driver_name TEXT,
  route TEXT NOT NULL,
  departure_at TIMESTAMPTZ,
  expected_arrival_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Dispatched', 'Arrived', 'Closed')),
  received_by TEXT,
  discrepancy_notes TEXT,
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS manifest_shipments (
  manifest_id UUID NOT NULL REFERENCES manifests(id) ON DELETE CASCADE,
  shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (manifest_id, shipment_id),
  UNIQUE (shipment_id)
);

CREATE TABLE IF NOT EXISTS delivery_assignments (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL UNIQUE REFERENCES shipments(id) ON DELETE CASCADE,
  rider_id UUID REFERENCES riders(id),
  route TEXT NOT NULL,
  instructions TEXT,
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Assigned'
    CHECK (status IN ('Assigned', 'Out for delivery', 'Delivered', 'Delivery attempted', 'Returned to station')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  recipient_name TEXT,
  proof_notes TEXT,
  completed_at TIMESTAMPTZ,
  assigned_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_categories (
  id UUID PRIMARY KEY,
  category_name TEXT NOT NULL UNIQUE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('income', 'expense')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS financial_entries (
  id UUID PRIMARY KEY,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('income', 'expense')),
  category_id UUID NOT NULL REFERENCES finance_categories(id),
  amount_kes NUMERIC(14, 2) NOT NULL CHECK (amount_kes > 0),
  station_id UUID REFERENCES stations(id),
  shipment_id UUID REFERENCES shipments(id),
  reference TEXT,
  description TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS financial_entries_type_date_idx
  ON financial_entries (entry_type, occurred_at DESC);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id UUID PRIMARY KEY,
  shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('sms', 'email', 'in_app')),
  recipient TEXT NOT NULL,
  template_key TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notification_outbox_pending_idx
  ON notification_outbox (available_at, created_at)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS tenant_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO stations (id, station_code, name, town, capacity)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'STN-NBO', 'Nairobi', 'Nairobi', 50),
  ('00000000-0000-4000-8000-000000000002', 'STN-RUI', 'Ruiru', 'Ruiru', 50),
  ('00000000-0000-4000-8000-000000000003', 'STN-THI', 'Thika', 'Thika', 50),
  ('00000000-0000-4000-8000-000000000004', 'STN-MW1', 'Mwea 1', 'Mwea 1', 50),
  ('00000000-0000-4000-8000-000000000005', 'STN-MW2', 'Mwea 2', 'Mwea 2', 50),
  ('00000000-0000-4000-8000-000000000006', 'STN-MW3', 'Mwea 3', 'Mwea 3', 50),
  ('00000000-0000-4000-8000-000000000007', 'STN-MW4', 'Mwea 4', 'Mwea 4', 50),
  ('00000000-0000-4000-8000-000000000008', 'STN-EMB', 'Embu Main', 'Embu Main', 50),
  ('00000000-0000-4000-8000-000000000009', 'STN-EBS', 'Embu Stage', 'Embu Stage', 50),
  ('00000000-0000-4000-8000-000000000010', 'STN-SIA', 'Siakago', 'Siakago', 50),
  ('00000000-0000-4000-8000-000000000011', 'STN-VOI', 'Voi', 'Voi', 50),
  ('00000000-0000-4000-8000-000000000012', 'STN-KIT', 'Kitui', 'Kitui', 50),
  ('00000000-0000-4000-8000-000000000013', 'STN-KAE', 'Kaewa', 'Kaewa', 50),
  ('00000000-0000-4000-8000-000000000014', 'STN-KAB', 'Kabati', 'Kabati', 50),
  ('00000000-0000-4000-8000-000000000015', 'STN-KAN', 'Kanyonyo', 'Kanyonyo', 50),
  ('00000000-0000-4000-8000-000000000016', 'STN-MTW', 'Mtwapa', 'Mtwapa', 50),
  ('00000000-0000-4000-8000-000000000017', 'STN-MBA', 'Mombasa', 'Mombasa', 50),
  ('00000000-0000-4000-8000-000000000018', 'STN-KIL', 'Kilifi', 'Kilifi', 50),
  ('00000000-0000-4000-8000-000000000019', 'STN-MAL', 'Malindi', 'Malindi', 50),
  ('00000000-0000-4000-8000-000000000020', 'STN-KAR', 'Karurumo', 'Karurumo', 50),
  ('00000000-0000-4000-8000-000000000021', 'STN-ISH', 'Ishiara', 'Ishiara', 50),
  ('00000000-0000-4000-8000-000000000022', 'STN-RUN', 'Runyenjes', 'Runyenjes', 50),
  ('00000000-0000-4000-8000-000000000023', 'STN-KAT', 'Kathwana', 'Kathwana', 50),
  ('00000000-0000-4000-8000-000000000024', 'STN-TUN', 'Tunyai', 'Tunyai', 50),
  ('00000000-0000-4000-8000-000000000025', 'STN-MIT', 'Mitunguu', 'Mitunguu', 50),
  ('00000000-0000-4000-8000-000000000026', 'STN-CHU', 'Chuka', 'Chuka', 50),
  ('00000000-0000-4000-8000-000000000027', 'STN-NKU', 'Nkubu', 'Nkubu', 50),
  ('00000000-0000-4000-8000-000000000028', 'STN-MER', 'Meru', 'Meru', 50)
ON CONFLICT (station_code) DO NOTHING;

INSERT INTO vehicles (registration, route_group)
VALUES
  ('KCT 227A', 'Kenya network'),
  ('KDP 674P', 'Kenya network'),
  ('KDP 018Q', 'Kenya network'),
  ('KDR 819D', 'Kenya network'),
  ('KDB 116D', 'Kenya network'),
  ('KCQ 121Y', 'Mombasa-bound'),
  ('KCQ 130Y', 'Mombasa-bound'),
  ('KDW 865A', 'Mombasa-bound'),
  ('KDW 866A', 'Mombasa-bound'),
  ('KCE 990Q', 'Mombasa-bound'),
  ('KCE 988Q', 'Mombasa-bound'),
  ('KBH 004C', 'Mombasa-bound'),
  ('KBT 498W', 'Mombasa-bound'),
  ('KBU 681H', 'Mombasa-bound')
ON CONFLICT (registration) DO NOTHING;

INSERT INTO finance_categories (id, category_name, entry_type)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'Courier charges', 'income'),
  ('00000000-0000-4000-8000-000000000002', 'Delivery fees', 'income'),
  ('00000000-0000-4000-8000-000000000003', 'Packaging', 'income'),
  ('00000000-0000-4000-8000-000000000004', 'Other income', 'income'),
  ('00000000-0000-4000-8000-000000000005', 'Airtime', 'expense'),
  ('00000000-0000-4000-8000-000000000006', 'Subsistence', 'expense'),
  ('00000000-0000-4000-8000-000000000007', 'Fare', 'expense'),
  ('00000000-0000-4000-8000-000000000008', 'Stationery', 'expense'),
  ('00000000-0000-4000-8000-000000000009', 'Loading & Offloading', 'expense'),
  ('00000000-0000-4000-8000-000000000010', 'Wages', 'expense'),
  ('00000000-0000-4000-8000-000000000011', 'Miscellaneous', 'expense'),
  ('00000000-0000-4000-8000-000000000012', 'Commission', 'expense')
ON CONFLICT (category_name) DO NOTHING;
