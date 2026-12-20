ALTER TABLE tenant_memberships
  DROP CONSTRAINT IF EXISTS tenant_memberships_role_check;

ALTER TABLE tenant_memberships
  ADD CONSTRAINT tenant_memberships_role_check
  CHECK (role IN (
    'tenant_owner', 'admin', 'manager', 'operations', 'finance',
    'station_agent', 'rider', 'driver', 'viewer'
  ));

ALTER TABLE platform_invitations
  DROP CONSTRAINT IF EXISTS platform_invitations_tenant_role_check;

ALTER TABLE platform_invitations
  ADD CONSTRAINT platform_invitations_tenant_role_check
  CHECK (tenant_role IS NULL OR tenant_role IN (
    'admin', 'manager', 'operations', 'finance',
    'station_agent', 'rider', 'driver', 'viewer'
  ));
