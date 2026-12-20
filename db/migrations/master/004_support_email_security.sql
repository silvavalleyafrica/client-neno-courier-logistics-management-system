CREATE TABLE IF NOT EXISTS auth_password_reset_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS auth_password_reset_user_created_idx
  ON auth_password_reset_tokens (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_invitations (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  invitation_type TEXT NOT NULL
    CHECK (invitation_type IN ('platform_support', 'tenant_member')),
  system_role TEXT NOT NULL
    CHECK (system_role IN ('platform_support', 'none')),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  tenant_role TEXT
    CHECK (tenant_role IS NULL OR tenant_role IN (
      'admin', 'manager', 'operations', 'finance', 'station_agent', 'rider', 'viewer'
    )),
  token_hash CHAR(64) NOT NULL UNIQUE,
  invited_by_user_id UUID REFERENCES platform_users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT platform_invitations_scope_check CHECK (
    (invitation_type = 'platform_support' AND system_role = 'platform_support'
      AND tenant_id IS NULL AND tenant_role IS NULL)
    OR
    (invitation_type = 'tenant_member' AND system_role = 'none'
      AND tenant_id IS NOT NULL AND tenant_role IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS platform_invitations_pending_scope_unique
  ON platform_invitations (
    LOWER(email),
    COALESCE(tenant_id, '00000000-0000-4000-8000-000000000000'::UUID)
  )
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS platform_support_tickets (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  requester_user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE RESTRICT,
  assigned_to_user_id UUID REFERENCES platform_users(id) ON DELETE SET NULL,
  subject TEXT NOT NULL CHECK (char_length(subject) BETWEEN 4 AND 180),
  category TEXT NOT NULL
    CHECK (category IN ('account', 'billing', 'shipment', 'technical', 'other')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'awaiting_customer', 'resolved', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS platform_support_tickets_queue_idx
  ON platform_support_tickets (status, priority, updated_at DESC);

CREATE INDEX IF NOT EXISTS platform_support_tickets_requester_idx
  ON platform_support_tickets (tenant_id, requester_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS platform_support_messages (
  id UUID PRIMARY KEY,
  ticket_id UUID NOT NULL REFERENCES platform_support_tickets(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE RESTRICT,
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 10000),
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS platform_support_messages_ticket_created_idx
  ON platform_support_messages (ticket_id, created_at);
