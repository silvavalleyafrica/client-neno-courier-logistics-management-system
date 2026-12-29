CREATE TABLE IF NOT EXISTS mobile_device_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL CHECK (char_length(device_name) BETWEEN 1 AND 80),
  app_version TEXT NOT NULL DEFAULT '' CHECK (char_length(app_version) <= 40),
  access_token_hash CHAR(64) NOT NULL UNIQUE,
  access_expires_at TIMESTAMPTZ NOT NULL,
  refresh_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  CHECK (refresh_expires_at > access_expires_at)
);

CREATE INDEX IF NOT EXISTS mobile_device_sessions_user_active_idx
  ON mobile_device_sessions (user_id, last_seen_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS mobile_refresh_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES mobile_device_sessions(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_at TIMESTAMPTZ,
  replaced_by_hash CHAR(64),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS mobile_refresh_tokens_session_idx
  ON mobile_refresh_tokens (session_id, expires_at);
