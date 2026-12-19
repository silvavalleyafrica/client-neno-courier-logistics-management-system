import "server-only";
import { randomUUID } from "node:crypto";
import { getMasterDatabase, tenantDatabaseEnvKey, checkTenantDatabaseReadiness } from "./database";
import { hashPassword } from "./auth";

type TenantStatus = "active" | "suspended" | "provisioning";

export type TenantWorkspaceInfo = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
};

export async function getTenantWorkspaceInfo(identifier: string): Promise<TenantWorkspaceInfo | null> {
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identifier)
    && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identifier)
  ) {
    return null;
  }
  const result = await getMasterDatabase().query<TenantWorkspaceInfo>(
    `SELECT id, name, slug, status
     FROM tenants
     WHERE slug = $1 OR id::text = $1
     LIMIT 1`,
    [identifier],
  );
  return result.rows[0] ?? null;
}

export type PlatformOrganization = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
  databaseEnvKey: string;
  databaseConfigured: boolean;
  databaseReady: boolean;
  databaseReason: "not_configured" | "database_shared" | "unreachable" | "migrations_pending" | null;
};

function isUniqueViolation(error: unknown): error is Error & { code: string } {
  return error instanceof Error
    && "code" in error
    && error.code === "23505";
}

export async function registerOrganization(input: {
  organizationName: string;
  slug: string;
  ownerName: string;
  email: string;
  password: string;
}) {
  const passwordHash = await hashPassword(input.password);
  const pool = getMasterDatabase();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [73420104]);
    const activeAdmin = await client.query(
      `SELECT 1 FROM platform_users
       WHERE system_role = 'super_admin' AND status = 'active'
       LIMIT 1`,
    );
    if (!activeAdmin.rowCount) {
      await client.query("ROLLBACK");
      return "system_not_ready" as const;
    }

    const tenantId = randomUUID();
    const userId = randomUUID();
    await client.query(
      `INSERT INTO tenants (id, name, slug, database_env_key, status)
       VALUES ($1, $2, $3, $4, 'provisioning')`,
      [tenantId, input.organizationName, input.slug, tenantDatabaseEnvKey(input.slug)],
    );
    await client.query(
      `INSERT INTO platform_users
         (id, email, full_name, password_hash, system_role, status)
       VALUES ($1, $2, $3, $4, 'none', 'active')`,
      [userId, input.email, input.ownerName, passwordHash],
    );
    await client.query(
      `INSERT INTO tenant_memberships (id, user_id, tenant_id, role, status)
       VALUES ($1, $2, $3, 'tenant_owner', 'suspended')`,
      [randomUUID(), userId, tenantId],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, 'organization.signup.received', 'tenant', $3, $4::jsonb)`,
      [
        randomUUID(),
        tenantId,
        tenantId,
        JSON.stringify({ organizationName: input.organizationName, slug: input.slug }),
      ],
    );
    await client.query("COMMIT");
    return "registered" as const;
  } catch (error) {
    await client.query("ROLLBACK");
    if (isUniqueViolation(error)) return "already_exists" as const;
    throw error;
  } finally {
    client.release();
  }
}

export async function listPlatformOrganizations(): Promise<PlatformOrganization[]> {
  const result = await getMasterDatabase().query<{
    id: string;
    name: string;
    slug: string;
    status: TenantStatus;
    created_at: Date;
    owner_name: string | null;
    owner_email: string | null;
    database_env_key: string;
  }>(
    `SELECT
       t.id,
       t.name,
       t.slug,
       t.status,
       t.created_at,
       owner.full_name AS owner_name,
       owner.email AS owner_email,
       t.database_env_key
     FROM tenants t
     LEFT JOIN LATERAL (
       SELECT u.full_name, u.email
       FROM tenant_memberships m
       JOIN platform_users u ON u.id = m.user_id
       WHERE m.tenant_id = t.id AND m.role = 'tenant_owner'
       ORDER BY m.created_at
       LIMIT 1
     ) owner ON TRUE
     ORDER BY
       CASE t.status WHEN 'provisioning' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END,
       t.created_at DESC`,
  );

  return Promise.all(result.rows.map(async (organization) => {
    const databaseEnvKey = tenantDatabaseEnvKey(organization.slug);
    const readiness = organization.database_env_key === databaseEnvKey
      ? await checkTenantDatabaseReadiness(organization.slug)
      : { configured: false, ready: false, reason: "not_configured" as const };
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      createdAt: organization.created_at.toISOString(),
      ownerName: organization.owner_name,
      ownerEmail: organization.owner_email,
      databaseEnvKey,
      databaseConfigured: readiness.configured,
      databaseReady: readiness.ready,
      databaseReason: readiness.reason,
    };
  }));
}

export async function setTenantStatus(
  tenantId: string,
  status: "active" | "suspended",
  actorId: string,
) {
  if (status === "active") {
    const tenant = await getMasterDatabase().query<{ slug: string; database_env_key: string }>(
      "SELECT slug, database_env_key FROM tenants WHERE id = $1",
      [tenantId],
    );
    if (!tenant.rows[0]) return { updated: false, reason: "not_found" as const };
    const expectedEnvKey = tenantDatabaseEnvKey(tenant.rows[0].slug);
    if (tenant.rows[0].database_env_key !== expectedEnvKey) {
      return {
        updated: false,
        reason: "database_not_ready" as const,
        databaseReason: "not_configured" as const,
        databaseEnvKey: expectedEnvKey,
      };
    }
    const readiness = await checkTenantDatabaseReadiness(tenant.rows[0].slug);
    if (!readiness.ready) {
      return {
        updated: false,
        reason: "database_not_ready" as const,
        databaseReason: readiness.reason,
        databaseEnvKey: tenantDatabaseEnvKey(tenant.rows[0].slug),
      };
    }
  }

  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const tenant = await client.query<{ status: TenantStatus }>(
      "SELECT status FROM tenants WHERE id = $1 FOR UPDATE",
      [tenantId],
    );
    if (!tenant.rows[0]) {
      await client.query("ROLLBACK");
      return { updated: false, reason: "not_found" as const };
    }
    if (tenant.rows[0].status === status) {
      await client.query("COMMIT");
      return { updated: true, reason: null };
    }

    await client.query(
      "UPDATE tenants SET status = $2, updated_at = NOW() WHERE id = $1",
      [tenantId, status],
    );
    await client.query(
      "UPDATE tenant_memberships SET status = $2 WHERE tenant_id = $1",
      [tenantId, status === "active" ? "active" : "suspended"],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, 'tenant', $3, $5::jsonb)`,
      [
        randomUUID(),
        actorId,
        tenantId,
        status === "active" ? "organization.activated" : "organization.suspended",
        JSON.stringify({ fromStatus: tenant.rows[0].status, toStatus: status }),
      ],
    );
    await client.query("COMMIT");
    return { updated: true, reason: null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
