ALTER TABLE tenant_memberships
  ADD COLUMN IF NOT EXISTS permission_map JSONB;

ALTER TABLE platform_invitations
  ADD COLUMN IF NOT EXISTS permission_map JSONB;

ALTER TABLE tenant_memberships
  ADD CONSTRAINT tenant_memberships_permission_map_object
  CHECK (permission_map IS NULL OR jsonb_typeof(permission_map) = 'object');

ALTER TABLE platform_invitations
  ADD CONSTRAINT platform_invitations_permission_map_object
  CHECK (permission_map IS NULL OR jsonb_typeof(permission_map) = 'object');
