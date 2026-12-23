ALTER TABLE tenant_memberships
  ADD COLUMN IF NOT EXISTS station_id UUID,
  ADD COLUMN IF NOT EXISTS station_scope TEXT
    CHECK (station_scope IN ('headquarters', 'station'));

ALTER TABLE platform_invitations
  ADD COLUMN IF NOT EXISTS station_id UUID,
  ADD COLUMN IF NOT EXISTS employee_id UUID,
  ADD COLUMN IF NOT EXISTS station_scope TEXT
    CHECK (station_scope IN ('headquarters', 'station'));

ALTER TABLE platform_plans
  ADD COLUMN IF NOT EXISTS seat_monthly_rate_kes NUMERIC(12, 2) NOT NULL DEFAULT 500
    CHECK (seat_monthly_rate_kes >= 0);

CREATE TABLE IF NOT EXISTS tenant_seats (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  employee_id UUID,
  email TEXT NOT NULL,
  user_id UUID REFERENCES platform_users(id) ON DELETE SET NULL,
  invitation_id UUID REFERENCES platform_invitations(id) ON DELETE SET NULL,
  station_id UUID,
  seat_rate_kes NUMERIC(12, 2) NOT NULL CHECK (seat_rate_kes >= 0),
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_year_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '12 months'),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, employee_id)
);

CREATE INDEX IF NOT EXISTS tenant_seats_tenant_status_idx
  ON tenant_seats (tenant_id, status);

CREATE TABLE IF NOT EXISTS platform_invoices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seat_id UUID REFERENCES tenant_seats(id) ON DELETE SET NULL,
  invoice_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_amount_kes NUMERIC(12, 2) NOT NULL CHECK (unit_amount_kes >= 0),
  total_amount_kes NUMERIC(12, 2) NOT NULL CHECK (total_amount_kes >= 0),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  due_at DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid', 'void')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS platform_invoices_tenant_status_idx
  ON platform_invoices (tenant_id, status, due_at);

CREATE TABLE IF NOT EXISTS platform_invoice_payments (
  id UUID PRIMARY KEY,
  invoice_id UUID NOT NULL REFERENCES platform_invoices(id),
  amount_kes NUMERIC(12, 2) NOT NULL CHECK (amount_kes > 0),
  reference TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_user_id UUID REFERENCES platform_users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_presence (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  station_id UUID,
  station_name TEXT NOT NULL DEFAULT '',
  client_kind TEXT NOT NULL CHECK (client_kind IN ('web', 'mobile', 'desktop', 'other')),
  device_name TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  disconnected_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS device_presence_tenant_last_seen_idx
  ON device_presence (tenant_id, last_seen_at DESC);
