ALTER TABLE auth_sessions
  DROP CONSTRAINT IF EXISTS auth_sessions_user_id_tenant_id_fkey;

ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS platform_access BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'auth_sessions'::regclass
      AND conname = 'auth_sessions_user_id_fkey'
  ) THEN
    ALTER TABLE auth_sessions
      ADD CONSTRAINT auth_sessions_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES platform_users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'auth_sessions'::regclass
      AND conname = 'auth_sessions_tenant_id_fkey'
  ) THEN
    ALTER TABLE auth_sessions
      ADD CONSTRAINT auth_sessions_tenant_id_fkey
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
