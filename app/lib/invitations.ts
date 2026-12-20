import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getMasterDatabase } from "./database";
import { hashPassword } from "./auth";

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
}) {
  const client = await getMasterDatabase().connect();
  const invitationId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  try {
    await client.query("BEGIN");
    if (input.tenantId) {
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
          token_hash, invited_by_user_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
               NOW() + ($10 * INTERVAL '1 day'))`,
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
      ],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, 'platform.invitation.created', 'invitation', $4, $5::JSONB)`,
      [
        randomUUID(),
        input.invitedByUserId,
        input.tenantId,
        invitationId,
        JSON.stringify({ email: input.email, invitationType: input.type, tenantRole: input.tenantRole }),
      ],
    );
    await client.query("COMMIT");
    return { created: true as const, invitationId, token };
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
    }>(
      `SELECT u.id, u.full_name, u.email, m.role, m.status, m.created_at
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
      expires_at: Date;
      created_at: Date;
    }>(
      `SELECT id, email, full_name, tenant_role, expires_at, created_at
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

export async function acceptInvitation(input: {
  token: string;
  password?: string;
}) {
  const client = await getMasterDatabase().connect();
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
    }>(
      `SELECT id, email, full_name, invitation_type, system_role, tenant_id, tenant_role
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
    } else if (invitation.invitation_type === "platform_support") {
      await client.query(
        `UPDATE platform_users SET system_role = 'platform_support', updated_at = NOW()
         WHERE id = $1`,
        [userId],
      );
    }

    if (invitation.invitation_type === "tenant_member" && invitation.tenant_id && invitation.tenant_role) {
      await client.query(
        `INSERT INTO tenant_memberships (id, user_id, tenant_id, role, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (user_id, tenant_id) DO UPDATE SET
           role = EXCLUDED.role,
           status = 'active'`,
        [randomUUID(), userId, invitation.tenant_id, invitation.tenant_role],
      );
    }
    await client.query(
      `UPDATE platform_invitations SET accepted_at = NOW() WHERE id = $1`,
      [invitation.id],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'platform.invitation.accepted', 'platform_user', $2)`,
      [randomUUID(), userId, invitation.tenant_id],
    );
    await client.query("COMMIT");
    return {
      accepted: true as const,
      redirectTo: invitation.invitation_type === "tenant_member" && tenantPublicId
        ? `/${tenantPublicId}/login`
        : "/access",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
