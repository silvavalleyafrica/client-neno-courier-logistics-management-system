import { randomUUID } from "node:crypto";
import { getMasterDatabase, tenantDatabaseEnvKey, checkTenantDatabaseReadiness } from "./database";
import { hashPassword } from "./auth";

type TenantStatus = "active" | "suspended" | "provisioning";

export type TenantWorkspaceInfo = {
  id: string;
  publicId: string;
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
    `SELECT id, public_id AS "publicId", name, slug, status
     FROM tenants
     WHERE public_id::text = $1 OR slug = $1 OR id::text = $1
     LIMIT 1`,
    [identifier],
  );
  return result.rows[0] ?? null;
}

export type PlatformOrganization = {
  id: string;
  publicId: string;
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

export type PlatformAuditEvent = {
  id: string;
  eventType: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
  tenantName: string | null;
  tenantSlug: string | null;
};

export async function getPlatformOverview() {
  const [summary, events] = await Promise.all([
    getMasterDatabase().query<{
      organizations: number;
      active_organizations: number;
      pending_organizations: number;
      suspended_organizations: number;
      platform_users: number;
      tenant_users: number;
      active_subscriptions: number;
      trial_subscriptions: number;
      recent_events: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM tenants) AS organizations,
         (SELECT COUNT(*)::int FROM tenants WHERE status = 'active') AS active_organizations,
         (SELECT COUNT(*)::int FROM tenants WHERE status = 'provisioning') AS pending_organizations,
         (SELECT COUNT(*)::int FROM tenants WHERE status = 'suspended') AS suspended_organizations,
         (SELECT COUNT(*)::int FROM platform_users WHERE system_role IN ('super_admin', 'platform_support')) AS platform_users,
         (SELECT COUNT(*)::int FROM platform_users WHERE system_role = 'none') AS tenant_users,
         (SELECT COUNT(*)::int FROM tenant_subscriptions WHERE status = 'active') AS active_subscriptions,
         (SELECT COUNT(*)::int FROM tenant_subscriptions WHERE status = 'trial') AS trial_subscriptions,
         (SELECT COUNT(*)::int FROM platform_audit_events WHERE created_at > NOW() - INTERVAL '24 hours') AS recent_events`,
    ),
    listPlatformAuditEvents(8),
  ]);
  const totals = summary.rows[0];
  if (!totals) throw new Error("Platform overview could not be calculated.");
  return { ...totals, recentEvents: events };
}

export async function listPlatformAuditEvents(limit = 100): Promise<PlatformAuditEvent[]> {
  const boundedLimit = Math.min(Math.max(Math.trunc(limit), 1), 250);
  const result = await getMasterDatabase().query<{
    id: string;
    event_type: string;
    entity_type: string | null;
    entity_id: string | null;
    details: Record<string, unknown>;
    created_at: Date;
    actor_name: string | null;
    actor_email: string | null;
    tenant_name: string | null;
    tenant_slug: string | null;
  }>(
    `SELECT
       e.id,
       e.event_type,
       e.entity_type,
       e.entity_id,
       e.details,
       e.created_at,
       u.full_name AS actor_name,
       u.email AS actor_email,
       t.name AS tenant_name,
       t.slug AS tenant_slug
     FROM platform_audit_events e
     LEFT JOIN platform_users u ON u.id = e.actor_user_id
     LEFT JOIN tenants t ON t.id = e.tenant_id
     ORDER BY e.created_at DESC
     LIMIT $1`,
    [boundedLimit],
  );
  return result.rows.map((event) => ({
    id: event.id,
    eventType: event.event_type,
    entityType: event.entity_type,
    entityId: event.entity_id,
    details: event.details,
    createdAt: event.created_at.toISOString(),
    actorName: event.actor_name,
    actorEmail: event.actor_email,
    tenantName: event.tenant_name,
    tenantSlug: event.tenant_slug,
  }));
}

export async function getPlatformBillingOverview() {
  const [plans, subscriptions, invoices, seats] = await Promise.all([
    getMasterDatabase().query<{
      id: string;
      plan_key: string;
      name: string;
      monthly_price_kes: string;
      limits: Record<string, unknown>;
      is_active: boolean;
      seat_monthly_rate_kes: string;
    }>(
      `SELECT id, plan_key, name, monthly_price_kes, seat_monthly_rate_kes, limits, is_active
       FROM platform_plans
       ORDER BY is_active DESC, monthly_price_kes, name`,
    ),
    getMasterDatabase().query<{
      tenant_id: string;
      tenant_name: string;
      tenant_public_id: string;
      subscription_status: string;
      started_at: Date;
      current_period_end: Date | null;
      plan_name: string | null;
      monthly_price_kes: string | null;
      active_seats: number;
      invited_seats: number;
    }>(
      `SELECT
         t.id AS tenant_id,
         t.name AS tenant_name,
         t.public_id::TEXT AS tenant_public_id,
         s.status AS subscription_status,
         s.started_at,
         s.current_period_end,
         p.name AS plan_name,
         p.monthly_price_kes,
         COALESCE(seats.active_seats, 0)::INT AS active_seats,
         COALESCE(seats.invited_seats, 0)::INT AS invited_seats
       FROM tenants t
       LEFT JOIN tenant_subscriptions s ON s.tenant_id = t.id
       LEFT JOIN platform_plans p ON p.id = s.plan_id
       LEFT JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE status = 'active') AS active_seats,
                COUNT(*) FILTER (WHERE status = 'invited') AS invited_seats
         FROM tenant_seats WHERE tenant_id = t.id
       ) seats ON TRUE
       ORDER BY t.name`,
    ),
    getMasterDatabase().query<{
      id: string;
      tenant_id: string;
      tenant_name: string;
      invoice_key: string;
      description: string;
      quantity: number;
      unit_amount_kes: string;
      total_amount_kes: string;
      period_start: Date;
      period_end: Date;
      due_at: Date;
      status: string;
      created_at: Date;
      paid_amount_kes: string;
      payment_references: string | null;
    }>(
      `SELECT invoice.id, invoice.tenant_id, tenant.name AS tenant_name, invoice.invoice_key,
              invoice.description, invoice.quantity, invoice.unit_amount_kes,
              invoice.total_amount_kes, invoice.period_start, invoice.period_end,
              invoice.due_at, invoice.status, invoice.created_at,
              COALESCE(SUM(payment.amount_kes), 0)::TEXT AS paid_amount_kes,
              STRING_AGG(payment.reference, ', ' ORDER BY payment.recorded_at) AS payment_references
       FROM platform_invoices invoice
       JOIN tenants tenant ON tenant.id = invoice.tenant_id
       LEFT JOIN platform_invoice_payments payment ON payment.invoice_id = invoice.id
       GROUP BY invoice.id, tenant.name
       ORDER BY invoice.due_at DESC, invoice.created_at DESC
       LIMIT 500`,
    ),
    getMasterDatabase().query<{
      tenant_id: string;
      seat_count: number;
      active_count: number;
      invited_count: number;
    }>(
      `SELECT tenant_id, COUNT(*)::INT AS seat_count,
              COUNT(*) FILTER (WHERE status = 'active')::INT AS active_count,
              COUNT(*) FILTER (WHERE status = 'invited')::INT AS invited_count
       FROM tenant_seats GROUP BY tenant_id`,
    ),
  ]);
  return { plans: plans.rows, subscriptions: subscriptions.rows, invoices: invoices.rows, seats: seats.rows };
}

export async function listPlatformUsers() {
  const result = await getMasterDatabase().query<{
    id: string;
    full_name: string;
    email: string;
    system_role: "super_admin" | "platform_support" | "none";
    status: "active" | "suspended";
    created_at: Date;
    tenant_count: number;
  }>(
    `SELECT
       u.id,
       u.full_name,
       u.email,
       u.system_role,
       u.status,
       u.created_at,
       COUNT(m.id)::int AS tenant_count
     FROM platform_users u
     LEFT JOIN tenant_memberships m ON m.user_id = u.id
     GROUP BY u.id
     ORDER BY
       CASE u.system_role WHEN 'super_admin' THEN 0 WHEN 'platform_support' THEN 1 ELSE 2 END,
       u.created_at DESC`,
  );
  return result.rows;
}

export async function listUserWorkspaceAccess(userId: string) {
  const result = await getMasterDatabase().query<{
    public_id: string;
    name: string;
    tenant_status: TenantStatus;
    role: string;
    membership_status: string;
  }>(
    `SELECT tenant.public_id, tenant.name, tenant.status AS tenant_status,
            membership.role, membership.status AS membership_status
     FROM tenant_memberships membership
     JOIN tenants tenant ON tenant.id = membership.tenant_id
     WHERE membership.user_id = $1
     ORDER BY
       CASE WHEN tenant.status = 'active' AND membership.status = 'active' THEN 0 ELSE 1 END,
       tenant.name`,
    [userId],
  );
  return result.rows.map((workspace) => ({
    publicId: workspace.public_id,
    name: workspace.name,
    tenantStatus: workspace.tenant_status,
    role: workspace.role,
    membershipStatus: workspace.membership_status,
  }));
}

export async function setPlatformUserStatus(
  userId: string,
  status: "active" | "suspended",
  actorId: string,
) {
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const target = await client.query<{
      system_role: "super_admin" | "platform_support" | "none";
      status: "active" | "suspended";
    }>(
      "SELECT system_role, status FROM platform_users WHERE id = $1 FOR UPDATE",
      [userId],
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return { updated: false, reason: "not_found" as const };
    }

    if (status === "suspended" && userId === actorId) {
      await client.query("ROLLBACK");
      return { updated: false, reason: "cannot_suspend_self" as const };
    }
    if (status === "suspended" && target.rows[0].system_role === "super_admin") {
      const activeAdmins = await client.query<{ remaining: number }>(
        `SELECT COUNT(*)::int AS remaining
         FROM platform_users
         WHERE system_role = 'super_admin'
           AND status = 'active'
           AND id <> $1`,
        [userId],
      );
      if (activeAdmins.rows[0]?.remaining === 0) {
        await client.query("ROLLBACK");
        return { updated: false, reason: "last_super_admin" as const };
      }
    }

    if (target.rows[0].status === status) {
      await client.query("COMMIT");
      return { updated: true, reason: null };
    }

    await client.query(
      "UPDATE platform_users SET status = $2, updated_at = NOW() WHERE id = $1",
      [userId, status],
    );
    if (status === "suspended") {
      await client.query(
        "UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
        [userId],
      );
    }
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, 'platform_user', $4, $5::jsonb)`,
      [
        randomUUID(),
        actorId,
        status === "active" ? "platform.user.activated" : "platform.user.suspended",
        userId,
        JSON.stringify({ fromStatus: target.rows[0].status, toStatus: status }),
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

export async function listPlatformSettings() {
  const result = await getMasterDatabase().query<{
    setting_key: string;
    setting_value: unknown;
    updated_at: Date;
  }>(
    `SELECT setting_key, setting_value, updated_at
     FROM platform_settings
     ORDER BY setting_key`,
  );
  return result.rows;
}

function isUniqueViolation(error: unknown): error is Error & { code: string } {
  return error instanceof Error
    && "code" in error
    && error.code === "23505";
}

export async function registerOrganization(input: {
  organizationName: string;
  ownerName: string;
  email: string;
  password?: string;
}) {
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

    const publicId = randomUUID();
    const tenantId = randomUUID();
    const slugBase = input.organizationName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 35) || "organization";
    const internalSlug = `${slugBase}-${randomUUID().replace(/-/g, "").slice(0, 10)}`;
    await client.query(
      `INSERT INTO tenants (id, public_id, name, slug, database_env_key, status)
       VALUES ($1, $2, $3, $4, $5, 'provisioning')`,
      [tenantId, publicId, input.organizationName, internalSlug, tenantDatabaseEnvKey(internalSlug)],
    );
    const existingUser = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM platform_users
       WHERE LOWER(email) = LOWER($1)
       FOR UPDATE`,
      [input.email],
    );
    if (existingUser.rows[0]?.status === "suspended") {
      await client.query("ROLLBACK");
      return "account_suspended" as const;
    }
    let userId = existingUser.rows[0]?.id;
    if (!userId) {
      if (!input.password
        || input.password.length < 12
        || input.password.length > 128) {
        await client.query("ROLLBACK");
        return "password_required" as const;
      }
      userId = randomUUID();
      const passwordHash = await hashPassword(input.password);
      await client.query(
        `INSERT INTO platform_users
           (id, email, full_name, password_hash, system_role, status)
         VALUES ($1, $2, $3, $4, 'none', 'active')`,
        [userId, input.email, input.ownerName, passwordHash],
      );
    }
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
        JSON.stringify({ organizationName: input.organizationName, publicId }),
      ],
    );
    await client.query("COMMIT");
    return "registered" as const;
  } catch (error) {
    await client.query("ROLLBACK");
    if (isUniqueViolation(error)) return "account_or_organization_already_exists" as const;
    throw error;
  } finally {
    client.release();
  }
}

export async function listPlatformOrganizations(): Promise<PlatformOrganization[]> {
  const result = await getMasterDatabase().query<{
    id: string;
    public_id: string;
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
       t.public_id,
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
      publicId: organization.public_id,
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
