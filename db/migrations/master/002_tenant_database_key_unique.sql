CREATE UNIQUE INDEX IF NOT EXISTS tenants_database_env_key_unique
  ON tenants (database_env_key);
