import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getMasterDatabase } from "./database";
import {
  createSessionForUser,
  hashPassword,
  setUserSessionCookie,
} from "./auth";

const invitationLifetimeDays = 7;

export const tenantInvitationRoles = [
  "admin",
  "manager",
  "operations",
  "finance",
  "station_agent",
  "rider",
  "driver",
  "viewer",
] as const;

export type TenantInvitationRole = (typeof tenantInvitationRoles)[number];
export type InvitationType = "platform_support" | "tenant_member";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInvitation(input: {
  email: string;
  fullName: string;
  type: InvitationType;
  tenantId: string | null;
  tenantRole: TenantInvitationRole | null;
  invitedByUserId: string;
  stationId?: string | null;
  stationScope?: "headquarters" | "station" | null;
  employeeId?: string | null;
  permissionMap?: Record<string, string[]> | null;
}) {
  const client = await getMasterDatabase().connect();
  const invitationId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  let firstYearInvoiceIssued = false;
  try {
    await client.query("BEGIN");
    if (input.tenantId) {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`${input.tenantId}:${input.email.toLowerCase()}`],
      );
      const tenant = await client.query<{ status: string }>(
        "SELECT status FROM tenants WHERE id = $1 FOR SHARE",
        [input.tenantId],
      );
      if (tenant.rows[0]?.status !== "active") {
        await client.query("ROLLBACK");
        return { created: false as const, reason: "tenant_inactive" as const };
      }
    }

    await client.query(
      `UPDATE platform_invitations
       SET revoked_at = NOW()
       WHERE LOWER(email) = $1
         AND tenant_id IS NOT DISTINCT FROM $2::UUID
         AND accepted_at IS NULL
         AND revoked_at IS NULL`,
      [input.email, input.tenantId],
    );
    await client.query(
      `INSERT INTO platform_invitations
         (id, email, full_name, invitation_type, system_role, tenant_id, tenant_role,
          token_hash, invited_by_user_id, expires_at, station_id, employee_id, station_scope,
          permission_map)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
               NOW() + ($10 * INTERVAL '1 day'), $11, $12, $13, $14::JSONB)`,
      [
        invitationId,
        input.email,
        input.fullName,
        input.type,
        input.type === "platform_support" ? "platform_support" : "none",
        input.tenantId,
        input.tenantRole,
        hashToken(token),
        input.invitedByUserId,
        invitationLifetimeDays,
        input.stationId ?? null,
        input.employeeId ?? null,
        input.stationScope ?? (input.stationId ? "station" : null),
        input.permissionMap === undefined || input.permissionMap === null
          ? null
          : JSON.stringify(input.permissionMap),
      ],
    );
    if (input.type === "tenant_member" && input.tenantId) {
      const rateResult = await client.query<{ seat_monthly_rate_kes: string }>(
        `SELECT COALESCE(plan.seat_monthly_rate_kes, 500)::TEXT AS seat_monthly_rate_kes
         FROM tenants tenant
         LEFT JOIN tenant_subscriptions subscription ON subscription.tenant_id = tenant.id
         LEFT JOIN platform_plans plan ON plan.id = subscription.plan_id
         WHERE tenant.id = $1`,
        [input.tenantId],
      );
      const rate = Number(rateResult.rows[0]?.seat_monthly_rate_kes ?? 500);
      let seatId: string;
      if (input.employeeId) {
        const duplicateSeat = await client.query<{ id: string; employee_id: string | null }>(
          `SELECT id, employee_id FROM tenant_seats
           WHERE tenant_id = $1 AND LOWER(email) = LOWER($2) AND status <> 'disabled'
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [input.tenantId, input.email],
        );
        if (duplicateSeat.rows[0]?.employee_id
          && duplicateSeat.rows[0].employee_id !== input.employeeId) {
          throw new Error("This email already belongs to another billable employee seat.");
        }
        if (duplicateSeat.rows[0]) {
          seatId = duplicateSeat.rows[0].id;
          await client.query(
            `UPDATE tenant_seats
             SET employee_id = $2, email = $3, invitation_id = $4, station_id = $5,
                 seat_rate_kes = $6, updated_at = NOW()
             WHERE id = $1`,
            [seatId, input.employeeId, input.email, invitationId, input.stationId ?? null, rate],
          );
        } else {
          const seatResult = await client.query<{ id: string }>(
            `INSERT INTO tenant_seats
               (id, tenant_id, employee_id, email, invitation_id, station_id, seat_rate_kes, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'invited')
             ON CONFLICT (tenant_id, employee_id) DO UPDATE SET
               email = EXCLUDED.email, invitation_id = EXCLUDED.invitation_id,
               station_id = EXCLUDED.station_id, seat_rate_kes = EXCLUDED.seat_rate_kes,
                 invited_at = CASE
                   WHEN tenant_seats.status = 'disabled'
                     AND EXISTS (
                       SELECT 1 FROM platform_invoices invoice
                       WHERE invoice.seat_id = tenant_seats.id
                         AND invoice.invoice_key = 'seat:' || tenant_seats.id::TEXT || ':first-year'
                         AND invoice.status = 'void'
                     )
                   THEN EXCLUDED.invited_at ELSE tenant_seats.invited_at END,
                 first_year_ends_at = CASE
                   WHEN tenant_seats.status = 'disabled'
                     AND EXISTS (
                       SELECT 1 FROM platform_invoices invoice
                       WHERE invoice.seat_id = tenant_seats.id
                         AND invoice.invoice_key = 'seat:' || tenant_seats.id::TEXT || ':first-year'
                         AND invoice.status = 'void'
                     )
                   THEN EXCLUDED.first_year_ends_at ELSE tenant_seats.first_year_ends_at END,
               status = CASE WHEN tenant_seats.status = 'disabled' THEN 'invited' ELSE tenant_seats.status END,
               updated_at = NOW()
             RETURNING id`,
            [randomUUID(), input.tenantId, input.employeeId, input.email, invitationId, input.stationId ?? null, rate],
          );
          seatId = seatResult.rows[0].id;
        }
      } else {
        const existingSeat = await client.query<{ id: string; status: string }>(
          `SELECT id, status FROM tenant_seats
           WHERE tenant_id = $1 AND employee_id IS NULL AND LOWER(email) = LOWER($2)
             AND status <> 'disabled'
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [input.tenantId, input.email],
        );
        if (existingSeat.rows[0]) {
          seatId = existingSeat.rows[0].id;
          await client.query(
            `UPDATE tenant_seats
             SET invitation_id = $2, station_id = $3, seat_rate_kes = $4,
                 status = CASE WHEN status = 'active' THEN 'active' ELSE 'invited' END,
                 updated_at = NOW()
             WHERE id = $1`,
            [seatId, invitationId, input.stationId ?? null, rate],
          );
        } else {
          const seatResult = await client.query<{ id: string }>(
            `INSERT INTO tenant_seats
               (id, tenant_id, email, invitation_id, station_id, seat_rate_kes, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'invited')
             RETURNING id`,
            [randomUUID(), input.tenantId, input.email, invitationId, input.stationId ?? null, rate],
          );
          seatId = seatResult.rows[0].id;
        }
      }
      const seatStatus = await client.query<{ status: string }>(
        "SELECT status FROM tenant_seats WHERE id = $1",
        [seatId],
      );
      if (seatStatus.rows[0]?.status === "invited") {
        const invoice = await client.query(
          `INSERT INTO platform_invoices
             (id, tenant_id, seat_id, invoice_key, description, quantity, unit_amount_kes,
              total_amount_kes, period_start, period_end, due_at)
           VALUES ($1, $2, $3, $4, 'First 12 months of platform access', 12, $5, $6,
                   CURRENT_DATE, (CURRENT_DATE + INTERVAL '12 months')::DATE, (CURRENT_DATE + INTERVAL '14 days')::DATE)
           ON CONFLICT (invoice_key) DO UPDATE SET
             description = EXCLUDED.description, unit_amount_kes = EXCLUDED.unit_amount_kes,
             total_amount_kes = EXCLUDED.total_amount_kes, period_start = EXCLUDED.period_start,
             period_end = EXCLUDED.period_end, due_at = EXCLUDED.due_at,
             status = 'due', updated_at = NOW()
           WHERE platform_invoices.status = 'void'
           RETURNING id`,
          [randomUUID(), input.tenantId, seatId, `seat:${seatId}:first-year`, rate, rate * 12],
        );
        firstYearInvoiceIssued = Boolean(invoice.rowCount);
      }
    }
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, 'platform.invitation.created', 'invitation', $4, $5::JSONB)`,
      [
        randomUUID(),
        input.invitedByUserId,
        input.tenantId,
        invitationId,
        JSON.stringify({
          email: input.email,
          invitationType: input.type,
          tenantRole: input.tenantRole,
          stationId: input.stationId ?? null,
          stationScope: input.stationScope ?? (input.stationId ? "station" : null),
          permissionMap: input.permissionMap ?? null,
        }),
      ],
    );
    await client.query("COMMIT");
    return { created: true as const, invitationId, token, firstYearInvoiceIssued };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getInvitation(token: string) {
  const result = await getMasterDatabase().query<{
    id: string;
    email: string;
    full_name: string;
    invitation_type: InvitationType;
    tenant_role: TenantInvitationRole | null;
    tenant_name: string | null;
    tenant_public_id: string | null;
    expires_at: Date;
    existing_user: boolean;
  }>(
    `SELECT
       invitation.id,
       invitation.email,
       invitation.full_name,
       invitation.invitation_type,
       invitation.tenant_role,
       tenant.name AS tenant_name,
       tenant.public_id::TEXT AS tenant_public_id,
       invitation.expires_at,
       EXISTS (
         SELECT 1 FROM platform_users user_account
         WHERE LOWER(user_account.email) = LOWER(invitation.email)
       ) AS existing_user
     FROM platform_invitations invitation
     LEFT JOIN tenants tenant ON tenant.id = invitation.tenant_id
     WHERE invitation.token_hash = $1
       AND invitation.accepted_at IS NULL
       AND invitation.revoked_at IS NULL
       AND invitation.expires_at > NOW()`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function revokeInvitation(invitationId: string) {
  await getMasterDatabase().query(
    `UPDATE platform_invitations
     SET revoked_at = NOW()
     WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL`,
    [invitationId],
  );
}

export async function listTenantTeam(tenantId: string) {
  const [members, invitations] = await Promise.all([
    getMasterDatabase().query<{
      id: string;
      full_name: string;
      email: string;
      role: string;
      status: string;
      created_at: Date;
      station_id: string | null;
      station_scope: "headquarters" | "station" | null;
      permission_map: Record<string, string[]> | null;
    }>(
      `SELECT u.id, u.full_name, u.email, m.role, m.status, m.created_at,
              m.station_id, m.station_scope, m.permission_map
       FROM tenant_memberships m
       JOIN platform_users u ON u.id = m.user_id
       WHERE m.tenant_id = $1
       ORDER BY CASE m.role WHEN 'tenant_owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
                u.full_name`,
      [tenantId],
    ),
    getMasterDatabase().query<{
      id: string;
      email: string;
      full_name: string;
      tenant_role: string;
      station_id: string | null;
      station_scope: "headquarters" | "station" | null;
      permission_map: Record<string, string[]> | null;
      expires_at: Date;
      created_at: Date;
    }>(
      `SELECT id, email, full_name, tenant_role, station_id, station_scope,
              permission_map, expires_at, created_at
       FROM platform_invitations
       WHERE tenant_id = $1
         AND invitation_type = 'tenant_member'
         AND accepted_at IS NULL
         AND revoked_at IS NULL
         AND expires_at > NOW()
       ORDER BY created_at DESC`,
      [tenantId],
    ),
  ]);
  return { members: members.rows, invitations: invitations.rows };
}

export async function revokeTenantInvitation(invitationId: string, tenantId: string) {
  const result = await getMasterDatabase().query(
    `UPDATE platform_invitations
     SET revoked_at = NOW()
     WHERE id = $1 AND tenant_id = $2 AND invitation_type = 'tenant_member'
       AND accepted_at IS NULL AND revoked_at IS NULL`,
    [invitationId, tenantId],
  );
  return Boolean(result.rowCount);
}

export async function voidUndeliveredTenantInvitation(invitationId: string, tenantId: string) {
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE platform_invoices SET status = 'void', updated_at = NOW()
       WHERE tenant_id = $1 AND status = 'due'
         AND seat_id IN (SELECT id FROM tenant_seats WHERE invitation_id = $2)`,
      [tenantId, invitationId],
    );
    await client.query(
      `UPDATE tenant_seats SET status = 'disabled', updated_at = NOW()
       WHERE tenant_id = $1 AND invitation_id = $2`,
      [tenantId, invitationId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function acceptInvitation(input: {
  token: string;
  password?: string;
}) {
  const client = await getMasterDatabase().connect();
  let newUserSession: { token: string; expiresAt: Date } | null = null;
  try {
    await client.query("BEGIN");
    const invitationResult = await client.query<{
      id: string;
      email: string;
      full_name: string;
      invitation_type: InvitationType;
      system_role: "platform_support" | "none";
      tenant_id: string | null;
      tenant_role: TenantInvitationRole | null;
      station_id: string | null;
      station_scope: "headquarters" | "station" | null;
      permission_map: Record<string, string[]> | null;
    }>(
      `SELECT id, email, full_name, invitation_type, system_role, tenant_id, tenant_role,
              station_id, station_scope, permission_map
       FROM platform_invitations
       WHERE token_hash = $1
         AND accepted_at IS NULL
         AND revoked_at IS NULL
         AND expires_at > NOW()
       FOR UPDATE`,
      [hashToken(input.token)],
    );
    const invitation = invitationResult.rows[0];
    if (!invitation) {
      await client.query("ROLLBACK");
      return { accepted: false as const, reason: "invalid_invitation" as const };
    }
    let tenantPublicId: string | null = null;
    if (invitation.invitation_type === "tenant_member" && invitation.tenant_id) {
      const tenantResult = await client.query<{ public_id: string; status: string }>(
        "SELECT public_id::TEXT AS public_id, status FROM tenants WHERE id = $1 FOR UPDATE",
        [invitation.tenant_id],
      );
      const tenant = tenantResult.rows[0];
      if (!tenant || tenant.status !== "active") {
        await client.query("ROLLBACK");
        return { accepted: false as const, reason: "tenant_inactive" as const };
      }
      tenantPublicId = tenant.public_id;
    }

    const existingResult = await client.query<{
      id: string;
      status: string;
      system_role: string;
    }>(
      `SELECT id, status, system_role
       FROM platform_users
       WHERE LOWER(email) = LOWER($1)
       FOR UPDATE`,
      [invitation.email],
    );
    let userId = existingResult.rows[0]?.id;
    const existingUser = existingResult.rows[0];
    const isNewUser = !existingUser;
    if (existingUser?.status === "suspended") {
      await client.query("ROLLBACK");
      return { accepted: false as const, reason: "account_suspended" as const };
    }
    if (existingUser && invitation.invitation_type === "platform_support"
      && !["none", "platform_support"].includes(existingUser.system_role)) {
      await client.query("ROLLBACK");
      return { accepted: false as const, reason: "account_role_conflict" as const };
    }
    if (existingUser && invitation.invitation_type === "tenant_member"
      && existingUser.system_role !== "none") {
      await client.query("ROLLBACK");
      return { accepted: false as const, reason: "account_role_conflict" as const };
    }

    if (!existingUser) {
      if (!input.password || input.password.length < 12 || input.password.length > 128) {
        await client.query("ROLLBACK");
        return { accepted: false as const, reason: "password_required" as const };
      }
      userId = randomUUID();
      const passwordHash = await hashPassword(input.password);
      await client.query(
        `INSERT INTO platform_users (id, email, full_name, password_hash, system_role, status)
         VALUES ($1, $2, $3, $4, $5, 'active')`,
        [userId, invitation.email, invitation.full_name, passwordHash, invitation.system_role],
      );
      if (!invitation.tenant_id) {
        const defaultTenant = await client.query<{ id: string }>(
          `SELECT id FROM tenants
           WHERE slug = 'neno-courier' AND status = 'active'
           FOR SHARE`,
        );
        if (!defaultTenant.rows[0]) {
          await client.query("ROLLBACK");
          return { accepted: false as const, reason: "session_unavailable" as const };
        }
        newUserSession = await createSessionForUser(client, userId, defaultTenant.rows[0].id);
      } else {
        newUserSession = await createSessionForUser(client, userId, invitation.tenant_id);
      }
    } else if (invitation.invitation_type === "platform_support") {
      await client.query(
        `UPDATE platform_users SET system_role = 'platform_support', updated_at = NOW()
         WHERE id = $1`,
        [userId],
      );
    }

    if (invitation.invitation_type === "tenant_member" && invitation.tenant_id && invitation.tenant_role) {
      await client.query(
        `INSERT INTO tenant_memberships
           (id, user_id, tenant_id, role, status, station_id, station_scope, permission_map)
         VALUES ($1, $2, $3, $4, 'active', $5, $6, $7::JSONB)
         ON CONFLICT (user_id, tenant_id) DO UPDATE SET
           role = EXCLUDED.role,
           station_id = EXCLUDED.station_id,
           station_scope = EXCLUDED.station_scope,
           permission_map = EXCLUDED.permission_map,
           status = 'active'`,
        [
          randomUUID(),
          userId,
          invitation.tenant_id,
          invitation.tenant_role,
          invitation.station_id,
          invitation.station_scope,
          invitation.permission_map === null ? null : JSON.stringify(invitation.permission_map),
        ],
      );
      await client.query(
        `UPDATE tenant_seats
         SET user_id = $2, status = 'active', updated_at = NOW()
         WHERE invitation_id = $1`,
        [invitation.id, userId],
      );
    }
    await client.query(
      `UPDATE platform_invitations SET accepted_at = NOW() WHERE id = $1`,
      [invitation.id],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, 'platform.invitation.accepted', 'platform_user', $4, $5::JSONB)`,
      [
        randomUUID(),
        userId,
        invitation.tenant_id,
        userId,
        JSON.stringify({
          invitationId: invitation.id,
          tenantRole: invitation.tenant_role,
          stationId: invitation.station_id,
          stationScope: invitation.station_scope,
          permissionMap: invitation.permission_map,
        }),
      ],
    );
    await client.query("COMMIT");
    if (newUserSession) await setUserSessionCookie(newUserSession);
    return {
      accepted: true as const,
      authenticated: Boolean(newUserSession),
      redirectTo: invitation.invitation_type === "tenant_member" && tenantPublicId
        ? (isNewUser ? `/${tenantPublicId}` : `/${tenantPublicId}/login`)
        : "/access",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
