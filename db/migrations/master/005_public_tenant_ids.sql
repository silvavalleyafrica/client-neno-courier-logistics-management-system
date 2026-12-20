ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS public_id UUID;

UPDATE tenants
SET public_id = gen_random_uuid()
WHERE public_id IS NULL;

ALTER TABLE tenants
  ALTER COLUMN public_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN public_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS tenants_public_id_unique
  ON tenants (public_id);
